// Every party this app has run. Each is separate: its own people, look, and row
// in the database. To add one, add it here and add its row in supabase/setup.sql.

export type PlayerId = string;

export interface Player {
  id: PlayerId;
  name: string;
  colour: string;
}

/** Everyone who has ever played. Harrison is game master, so he isn't here. */
export const PEOPLE: Player[] = [
  { id: 'charlotte', name: 'Charlotte', colour: '#ff8fbd' },
  { id: 'terry', name: 'Terry', colour: '#ff8a1f' },
  { id: 'glenn', name: 'Glenn', colour: '#4fb9f5' },
  { id: 'dean', name: 'Dean', colour: '#8e6bf2' },
  { id: 'jodie', name: 'Jodie', colour: '#1fbfa4' },
  { id: 'jessica', name: 'Jessica', colour: '#ffc928' },
  { id: 'denise', name: 'Denise', colour: '#d948bd' },
  { id: 'tony', name: 'Tony', colour: '#8fcb2e' },
  { id: 'harvey', name: 'Harvey', colour: '#3563e0' },
  { id: 'tash', name: 'Tash', colour: '#a5693d' },
  { id: 'james', name: 'James', colour: '#ff5b4a' },
  { id: 'liv', name: 'Liv', colour: '#dcd8f7' },
];

export const personById = Object.fromEntries(PEOPLE.map((p) => [p.id, p])) as Record<PlayerId, Player>;

export type Theme = 'boxing' | 'midnight';

export interface PartyEvent {
  slug: string;
  name: string;
  theme: Theme;
  themeColour: string;
  roster: PlayerId[];
  confetti: string[];
  /** When to count down to, in the TV's own time zone, and the year it brings. */
  countdown?: { to: string; year: number };
  copy: {
    /** The first and last parts are picked out in gold. */
    title: [string, string, string];
    loading: string;
    /** Before the first round. */
    idle: string;
    noLeader: string;
    leader: string;
    jointLeaders: string;
    start: string;
    champion: string;
    jointChampions: string;
    pin: string;
    enter: string;
  };
}

export const EVENTS: PartyEvent[] = [
  {
    slug: 'new-years-eve',
    name: 'New Year’s Eve',
    theme: 'midnight',
    themeColour: '#141a4f',
    roster: ['charlotte', 'terry', 'glenn', 'dean', 'jodie', 'jessica', 'denise', 'tony', 'james', 'liv'],
    confetti: ['#ffd45e', '#ff4f8b', '#7fe3ff', '#ffffff', '#b48cff'],
    countdown: { to: '2027-01-01T00:00:00', year: 2027 },
    copy: {
      title: ['The', 'New Year’s Eve', 'Showdown'],
      loading: 'Chilling the fizz…',
      idle: 'Glasses ready…',
      noLeader: 'Who’s taking the glitterball?',
      leader: 'Holding the glitterball',
      jointLeaders: 'Neck and neck',
      start: 'Start the party',
      champion: 'New Year’s Eve champion',
      jointChampions: 'Joint New Year’s Eve champions',
      pin: 'Host’s PIN',
      enter: 'Join the party',
    },
  },
  {
    slug: 'boxing-day',
    name: 'Boxing Day',
    theme: 'boxing',
    themeColour: '#b3182b',
    roster: ['charlotte', 'terry', 'glenn', 'dean', 'jodie', 'jessica', 'denise', 'tony', 'harvey', 'tash'],
    confetti: ['#ffc928', '#e4322b', '#fff3d6', '#1fbfa4', '#ff8fbd'],
    copy: {
      title: ['The', 'Boxing Day', 'Bout'],
      loading: 'Lacing up the gloves…',
      idle: 'Seconds out…',
      noLeader: 'Who’s taking the belt?',
      leader: 'Holding the belt',
      jointLeaders: 'Neck and neck',
      start: 'Ring the bell',
      champion: 'Boxing Day champion',
      jointChampions: 'Joint Boxing Day champions',
      pin: 'Referee’s PIN',
      enter: 'Step into the ring',
    },
  },
];

/** Where / and /host lead. */
export const CURRENT_EVENT = 'new-years-eve';

export const eventBySlug = (slug: string) => EVENTS.find((e) => e.slug === slug);
