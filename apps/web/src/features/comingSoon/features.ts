/**
 * Everything the home screen shows that is not built yet. Each entry has one slug, used in the
 * `/coming-soon/<slug>` address, and one plain-language title. Add an entry here, link to it with
 * `comingSoonPath`, and the "in progress" page needs nothing else.
 */
export const COMING_SOON = {
  social: 'Social',
  'public-decks': 'Public decks',
  'study-groups': 'Study groups',
  profile: 'Profile',
  history: 'Study history',
  classmates: 'Classmates',
  gems: 'Gems',
  streak: 'Rewards',
  notifications: 'Notifications',
  'add-material': 'Adding material to study',
  paste: 'Paste text to study',
  youtube: 'Study from a YouTube video',
  more: 'More ways to add material',
  'challenge-friends': 'Challenge friends',
  'join-game': 'Join a game',
} as const;

export type ComingSoonSlug = keyof typeof COMING_SOON;

export const comingSoonPath = (slug: ComingSoonSlug): string => `/coming-soon/${slug}`;

export const isComingSoonSlug = (value: string | undefined): value is ComingSoonSlug =>
  value !== undefined && Object.hasOwn(COMING_SOON, value);

/** The title for a slug, or a readable fallback so an unknown address still gets a useful page. */
export const comingSoonTitle = (slug: string | undefined): string =>
  isComingSoonSlug(slug)
    ? COMING_SOON[slug]
    : slug
      ? slug.replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
      : 'This page';
