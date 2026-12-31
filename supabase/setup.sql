-- The party leaderboards: everything lives in the `boxing_day` schema, named
-- after the first one. Each event (Boxing Day, New Year's Eve) is its own row
-- of `state`, so one can never change another's scores.
--
-- Shares a Supabase project with other apps and touches nothing of theirs.
-- Paste into the SQL editor and run. Safe to run again, and to run over the
-- Boxing Day version: it keeps every score, photo and the PIN. The last lines
-- show what's there, and the PIN for the phone remote.
--
-- The first time only, add `boxing_day` to Exposed schemas (Project Settings →
-- Data API), at the END of the list: `public` must stay first.
--
-- The publishable key may read scores and photos. It can change them only
-- through the functions below, which check the PIN.

begin;

create schema if not exists boxing_day;
grant usage on schema boxing_day to anon, authenticated, service_role;

-- One row per event, each holding its whole competition, replaced as a unit.
create table if not exists boxing_day.state (
  id integer primary key,
  version integer not null default 0,
  photos_version integer not null default 0,
  data jsonb,
  updated_at timestamptz not null default now()
);

-- Upgrades the Boxing Day version, which had room for one event only.
alter table boxing_day.state drop constraint if exists state_id_check;
alter table boxing_day.state alter column id drop default;
alter table boxing_day.state add column if not exists slug text;
update boxing_day.state set slug = 'boxing-day' where id = 1 and slug is null;
insert into boxing_day.state (id, slug) values (1, 'boxing-day') on conflict do nothing;
alter table boxing_day.state alter column slug set not null;
create unique index if not exists state_slug on boxing_day.state (slug);
insert into boxing_day.state (id, slug) values (2, 'new-years-eve') on conflict do nothing;

-- A finished event refuses changes. Boxing Day is finished when this first
-- runs; after that the phone decides, so running it again changes nothing.
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'boxing_day' and table_name = 'state' and column_name = 'closed') then
    alter table boxing_day.state add column closed boolean not null default false;
    update boxing_day.state set closed = true where slug = 'boxing-day';
  end if;
end $$;

-- Photos belong to people, so every event shares them.
create table if not exists boxing_day.photos (
  player text primary key check (player ~ '^[a-z]{1,30}$'),
  image text not null check (image ~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$' and length(image) < 300000)
);

-- The PIN. Nobody can read this through the API.
create table if not exists boxing_day.host (
  id integer primary key default 1 check (id = 1),
  pin text not null,
  fails integer not null default 0,
  locked_until timestamptz not null default '-infinity'
);

insert into boxing_day.host (id, pin)
values (1, lpad(floor(random() * 1000000)::int::text, 6, '0')) on conflict do nothing;

alter table boxing_day.state enable row level security;
alter table boxing_day.photos enable row level security;
alter table boxing_day.host enable row level security;

revoke all on all tables in schema boxing_day from public, anon, authenticated;
grant select on boxing_day.state, boxing_day.photos to anon, authenticated;

drop policy if exists "anyone can watch" on boxing_day.state;
create policy "anyone can watch" on boxing_day.state for select using (true);
drop policy if exists "anyone can watch" on boxing_day.photos;
create policy "anyone can watch" on boxing_day.photos for select using (true);

-- null when the PIN is right, otherwise why not. Twenty wrong guesses in a row
-- locks the remote for a minute, so the PIN can't be guessed by brute force.
create or replace function boxing_day.check_pin(p_pin text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  h boxing_day.host;
begin
  select * into h from boxing_day.host where id = 1 for update;
  if h.locked_until > now() then
    return 'locked';
  end if;
  if h.pin is distinct from p_pin then
    update boxing_day.host
       set fails = case when h.fails >= 19 then 0 else h.fails + 1 end,
           locked_until = case when h.fails >= 19 then now() + interval '1 minute' else h.locked_until end
     where id = 1;
    return 'pin';
  end if;
  if h.fails > 0 then
    update boxing_day.host set fails = 0 where id = 1;
  end if;
  return null;
end $$;

-- Replaces one event's competition, unless it's finished or somebody else
-- changed it first. The Boxing Day version of the app names no event.
drop function if exists boxing_day.save_state(text, integer, jsonb);
create or replace function boxing_day.save_state(
  p_pin text, p_version integer, p_data jsonb, p_event text default 'boxing-day'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  problem text := boxing_day.check_pin(p_pin);
  s boxing_day.state;
begin
  if problem is not null then
    return jsonb_build_object('error', problem);
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 500000 then
    return jsonb_build_object('error', 'data');
  end if;
  select * into s from boxing_day.state where slug = p_event for update;
  if not found then
    return jsonb_build_object('error', 'event');
  end if;
  if s.closed then
    return jsonb_build_object('error', 'closed');
  end if;
  if s.version is distinct from p_version then
    return jsonb_build_object('error', 'conflict');
  end if;
  update boxing_day.state set data = p_data, version = version + 1, updated_at = now() where id = s.id;
  return jsonb_build_object('version', s.version + 1);
end $$;

-- Finishes an event, or opens it again. Its scores stay as they are.
create or replace function boxing_day.set_closed(p_pin text, p_event text, p_closed boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  problem text := boxing_day.check_pin(p_pin);
begin
  if problem is not null then
    return jsonb_build_object('error', problem);
  end if;
  update boxing_day.state set closed = coalesce(p_closed, false), version = version + 1 where slug = p_event;
  if not found then
    return jsonb_build_object('error', 'event');
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function boxing_day.save_photo(p_pin text, p_player text, p_image text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  problem text := boxing_day.check_pin(p_pin);
begin
  if problem is not null then
    return jsonb_build_object('error', problem);
  end if;
  if not exists (select 1 from boxing_day.photos where player = p_player)
     and (select count(*) from boxing_day.photos) >= 50 then
    return jsonb_build_object('error', 'data');
  end if;
  insert into boxing_day.photos (player, image) values (p_player, p_image)
  on conflict (player) do update set image = excluded.image;
  update boxing_day.state set photos_version = photos_version + 1;
  return jsonb_build_object('ok', true);
end $$;

revoke all on all functions in schema boxing_day from public, anon, authenticated;
grant execute on function boxing_day.save_state(text, integer, jsonb, text) to anon, authenticated;
grant execute on function boxing_day.set_closed(text, text, boolean) to anon, authenticated;
grant execute on function boxing_day.save_photo(text, text, text) to anon, authenticated;
grant execute on function boxing_day.check_pin(text) to anon, authenticated;

-- Live updates to the TV.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'boxing_day' and tablename = 'state') then
    alter publication supabase_realtime add table boxing_day.state;
  end if;
end $$;

commit;

-- Tells the data API about the changes.
notify pgrst, 'reload schema';

select slug as event,
       case when closed then 'finished' else 'open' end as status,
       coalesce(jsonb_array_length(data -> 'games'), 0) as rounds,
       (select count(*) from boxing_day.photos) as photos,
       (select pin from boxing_day.host) as "PIN for the phone remote"
  from boxing_day.state order by id;
