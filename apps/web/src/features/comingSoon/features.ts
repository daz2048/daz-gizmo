import { i18n } from '../../i18n/index.ts';

/**
 * Everything the home screen shows that is not built yet. Each entry has one slug, used in the
 * `/coming-soon/<slug>` address, and the key of its plain-language title in the `comingSoon` namespace.
 * Add an entry here (and its title to every language), link to it with `comingSoonPath`, and the
 * "in progress" page needs nothing else.
 */
export const COMING_SOON = {
  social: 'titles.social',
  'study-groups': 'titles.studyGroups',
  profile: 'titles.profile',
  history: 'titles.history',
  classmates: 'titles.classmates',
  gems: 'titles.gems',
  streak: 'titles.streak',
  notifications: 'titles.notifications',
  'add-material': 'titles.addMaterial',
  paste: 'titles.paste',
  youtube: 'titles.youtube',
  more: 'titles.more',
  'challenge-friends': 'titles.challengeFriends',
  'join-game': 'titles.joinGame',
} as const;

export type ComingSoonSlug = keyof typeof COMING_SOON;

export const comingSoonPath = (slug: ComingSoonSlug): string => `/coming-soon/${slug}`;

export const isComingSoonSlug = (value: string | undefined): value is ComingSoonSlug =>
  value !== undefined && Object.hasOwn(COMING_SOON, value);

/**
 * The title for a slug in the active language (or `lng`), or a readable fallback so an unknown
 * address still gets a useful page. Resolved when called, so it follows the language.
 */
export const comingSoonTitle = (slug: string | undefined, lng?: string): string => {
  const t = i18n.getFixedT(lng ?? null, 'comingSoon');
  if (isComingSoonSlug(slug)) return t(COMING_SOON[slug]);
  return slug
    ? slug.replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
    : t('fallbackTitle');
};
