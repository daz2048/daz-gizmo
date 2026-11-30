/** Where the project lives; the "coming soon" pages send people here to comment. */
export const REPO_URL = 'https://github.com/daz2048/julia-studyfox';
export const ISSUES_URL = `${REPO_URL}/issues`;

export const APP_NAME = 'Julia Studyfox';

/** A GitHub "new issue" page with the feature already named, so a request takes one click. */
export const newIssueUrl = (feature: string): string => {
  const params = new URLSearchParams({
    title: `Feature request: ${feature}`,
    body: `I would like to use **${feature}** in ${APP_NAME}.\n\nWhat I would use it for:\n`,
  });
  return `${REPO_URL}/issues/new?${params.toString()}`;
};
