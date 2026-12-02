# Social assumptions and investigation

## Confirmed constraints

- The production frontend is a static GitHub Pages site.
- GitHub Pages does not run the confidential OAuth code exchange, a database, request-rate enforcement,
  WebSocket rooms or a scheduled league worker.
- A GitHub username entered into the app proves nothing. GitHub must redirect from its OAuth flow or
  explicitly attribute a contribution in its own interface.
- GitHub's normal browser OAuth flow returns an authorization code. Exchanging it needs the OAuth client
  secret on a trusted server. The token endpoint is not a browser-safe CORS API.
- A public repository cannot represent private profiles, friend requests, groups or scores. Git retains
  removed history and gives repository readers the same read boundary.
- All runtime user records in a public repository would be searchable, forkable and effectively permanent.
- A PR can prove that a GitHub account proposed a public file. It cannot establish an in-app session and
  cannot let arbitrary users write to the main repository without permission.
- Browser-only files can be shared today, but every recipient must manually receive, inspect and import
  them.
- The Oracle ARM machine described by the user is 4 vCPUs, 2 GB RAM, Ubuntu. Its current free-tier
  eligibility, region availability and reclamation rules are not yet verified.

## Decision history

### Initial proposal: Supabase

The repository first proposed optional Social on Supabase for OAuth, Postgres, Row Level Security,
Realtime and Storage. That reduced operations work but created a hosted backend dependency and required
its free-tier and persistence constraints to be managed.

### Current proposal: self-hosted Oracle VM

The user selected the Oracle VM to avoid a paid managed service. The resulting design is:

- Git owns code, schemas, SQL migrations and deployment definitions.
- A Node/TypeScript API owns OAuth code exchange, sessions and authorisation.
- PostgreSQL owns private runtime records.
- Caddy terminates TLS.
- systemd runs and restarts the processes.
- A same-site custom domain is used for secure cookies.

This is not "all in Git": runtime records and encrypted database backups must remain outside Git.

### Other investigated options

- **GitHub Issues/PRs as the database:** feasible for public, reviewed content only; unsuitable for private
  state, normal in-app login, realtime games and private friend graphs.
- **Cloudflare Workers/D1:** less VM operations but adds another hosted platform, quota model and vendor
  binding.
- **Token in browser localStorage with direct GitHub access:** rejected because an XSS bug would expose a
  powerful token and it still does not safely solve the OAuth exchange.
- **WebRTC peer-to-peer:** can avoid a game server, but signalling and discovery remain necessary, users
  must be online together, network traversal is unreliable and there is no moderation boundary.
- **File-only sharing:** useful first slice and implemented locally; it does not provide accounts, friend
  relationships or server comparisons.

## Product assumptions

- Social is always optional; the existing local study product is complete without it.
- GitHub is the first and default identity provider.
- The initial server is a small pilot, not an unlimited free service.
- No chat or direct messaging is included in the first plan.
- Statistics are user-submitted aggregates, not verified or cheat-proof.
- Shared decks start as text-only and capped; remote scripts, unsafe HTML and uploaded executable content
  are never published.
- The Social account does not replace backup/restore and does not sync a user's complete card database.
- Public publication is moderated until automated abuse filters and removal tooling are proven.
- Account export and deletion are launch requirements, not later additions.

## Capacity assumptions to validate

These are design assumptions, not measured guarantees:

- One Node process and one PostgreSQL instance fit the initial invite-only cohort on 2 GB RAM.
- WebSocket state can live in the one Node process; cross-process room migration is not supported.
- A public gallery, user media, chat and high-volume realtime would exceed the initial safety/operations
  budget.
- A database backup copied only to the same VM is not a disaster-recovery solution.
- A custom HTTPS domain and automated TLS are available before OAuth registration.

## Required evidence before implementation of the service

- Oracle VM retention and region availability.
- Measured idle/load memory for Node, PostgreSQL and Caddy.
- DNS control and intended app/API subdomains.
- Off-VM backup destination and one successful restore.
- Privacy and minimum-age wording.
- Named moderator with a response target.
- Explicit invite-only and storage/request/room limits.
