# B25 — Social planning

This folder collects every decision, investigation and implementation note for the permanent backlog
item **B25**. The main backlog row still gives B25's priority, rank and dependency state.

## Status

- **B25 state:** To do; local sharing slice partially implemented in the current worktree, not committed.
- **Architecture:** static app plus an optional, separately operated Node/PostgreSQL service on an
  Oracle VM.
- **Git and source:** code, migrations, contracts and deployment definitions stay in Git.
- **Runtime social records:** PostgreSQL, not Git.
- **Current launch target:** small invite-only pilot.

## Records

| Record                                                              | Purpose                                                                                                                |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| [B25 implementation plan](B25-social.md)                            | Product boundary, architecture, delivery slices, tests and done criteria                                               |
| [Assumptions and investigation](assumptions-and-investigation.md)   | Why GitHub Pages/Git cannot provide private authenticated Social, why the VM was selected and what remains unverified  |
| [Without an external server](without-external-server.md)            | What can be delivered today with Pages, files and reviewed PRs, including the realistic scope of PR-based deck sharing |
| [Capabilities and prerequisites](capabilities-and-prerequisites.md) | Exact server-backed capability list and launch blockers                                                                |
| [Google authentication](google-auth.md)                             | Difficulty and design needed to add Google sign-in after the initial GitHub-only launch                                |
| [Progress](progress.md)                                             | Implemented slices, verification evidence and next blocked work                                                        |

## Working rules

- The default app remains local-first and usable without Social.
- Nothing is sent until the user takes an explicit Social action.
- Cards, schedules, complete review logs, gem data, backups and local preferences are not server records.
- A Social account is not cross-device card sync.
- No runtime user data, database export or secret is committed.
- No commit or push is made without explicit user approval.
