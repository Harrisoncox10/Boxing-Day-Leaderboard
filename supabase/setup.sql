-- Boxing Day leaderboard: everything lives in its own `boxing_day` schema.
--
-- Shares a Supabase project with other apps and touches nothing of theirs.
-- Paste into the SQL editor and run. Safe to run again: it keeps your scores,
-- photos and PIN. The last line shows the PIN for the phone remote.
--
-- Afterwards add `boxing_day` to Exposed schemas (Project Settings → Data API),
-- at the END of the list: `public` must stay first.
--
-- The publishable key may read scores and photos. It can change them only
-- through the two functions below, which check the PIN.

create schema if not exists boxing_day;
grant usage on schema boxing_day to anon, authenticated, service_role;

-- The whole competition: one row, replaced as a unit.
create table if not exists boxing_day.state (
  id integer primary key default 1 check (id = 1),
  version integer not null default 0,
  photos_version integer not null default 0,
  data jsonb,
  updated_at timestamptz not null default now()
);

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

insert into boxing_day.state (id) values (1) on conflict do nothing;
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

-- Replaces the competition, unless somebody else changed it first.
create or replace function boxing_day.save_state(p_pin text, p_version integer, p_data jsonb) returns jsonb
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
  update boxing_day.state set data = p_data, version = version + 1, updated_at = now()
   where id = 1 and version = p_version
  returning * into s;
  if not found then
    return jsonb_build_object('error', 'conflict');
  end if;
  return jsonb_build_object('version', s.version);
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
  update boxing_day.state set photos_version = photos_version + 1 where id = 1;
  return jsonb_build_object('ok', true);
end $$;

revoke all on all functions in schema boxing_day from public, anon, authenticated;
grant execute on function boxing_day.save_state(text, integer, jsonb) to anon, authenticated;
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

select pin as "PIN for the phone remote" from boxing_day.host;
