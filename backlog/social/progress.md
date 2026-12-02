# Social progress

## 2026-12-02

### Architecture and investigation

- Replaced the original Supabase direction with a proposed self-hosted Node/PostgreSQL service on the
  user's Oracle ARM VM.
- Recorded the rule that Git owns source and configuration, not runtime user records or database backups.
- Documented why GitHub Pages/Git cannot safely supply private authenticated Social.
- Documented the VM's single-instance constraints and the requirement for a custom same-site HTTPS domain.
- Moved B25's detailed planning into this dedicated folder.

### Backend-free sharing implemented in the current worktree

- Profile progress can be rendered as a 1200×630 PNG and shared with the Web Share API or downloaded.
- The export dialog now defaults to a native Julia Studyfox JSON deck format.
- The native export contains selected folders, decks, cards and referenced images.
- It excludes schedule, review history, gem ledger, uploaded mascots, profile settings and study settings.
- It uses the existing bundle schema and the existing previewed import path.
- English, French, Polish, Spanish, German and Ukrainian strings were added.
- Unit tests cover progress-card drawing and the content-only/privacy export boundary.

### Verification

At the end of the implementation pass:

- `npm run t` passed.
- `npm run verify` passed all 19 stages.
- No commit or push was made.

### Not started or blocked

- Node/PostgreSQL API workspace.
- GitHub OAuth and sessions.
- VM deployment and PostgreSQL migrations.
- Profile, friends, reports, stats, published decks, groups, challenges and live rooms.
- PR-based public deck curation.

### Current blockers

See [capabilities and prerequisites](capabilities-and-prerequisites.md). The next server slice is blocked
primarily on DNS/TLS, Oracle VM confirmation, an off-VM backup destination, legal/privacy and moderation
ownership.
