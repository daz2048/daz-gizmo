# Social capabilities and prerequisites

## Can be delivered

The following is deliverable through the planned self-hosted Node/PostgreSQL service on the Oracle VM:

- GitHub sign-in with an in-app profile.
- A private account and explicit settings for every shared field.
- Friends/following, block/mute and report.
- Opt-in daily aggregate stats and a public/private-to-friends weekly leaderboard.
- Public, unlisted, friends-only and group-only published decks.
- Public or invite-only study groups.
- Shareable progress-card images generated entirely on-device.
- Asynchronous seeded challenges with server-recorded results.
- A small real-time game using WebSocket, with strict room limits and a polling fallback.
- Account export and deletion.

### Conditions

- "Friends-only" means the API checks a server-side friendship relation at every read.
- "Private account" means the API stores account/session/social records; no raw card database is stored
  unless a deck is explicitly published.
- Public and unlisted decks still require publication and reporting/removal controls.
- Aggregate stats are self-reported and labelled accordingly.
- Live games are capped to the one-VM architecture and may remain invite-only.
- Account export includes the user's server-side Social records. Decks and study history that stayed local
  are exported by the existing browser backup.
- Deletion revokes sessions and deletes/anonymises server-side records according to the retention policy.

### Without the VM

Only progress/deck files and a maintainer-reviewed public Git/PR catalogue are practical. They do not
provide normal in-app authentication or private social state. See
[without an external server](without-external-server.md).

## Unresolved prerequisites

1. A DNS name and TLS plan for the Pages and API origins; a raw Oracle IP is not suitable for the OAuth callback and same-site cookies.
2. Oracle free-tier eligibility and current instance limits for the specific account/region.
3. An off-VM backup destination; runtime records must not be committed to Git.
4. A named moderation owner and response-time target.
5. Legal decision on minimum age, privacy/terms text and data retention.
6. Confirmation that the first launch is invite-only, with an explicit user/room/storage cap.

## Additional decisions before slice 2

- Exact app/API hostnames and whether the main app moves from the current GitHub Pages hostname to the
  selected custom domain.
- GitHub OAuth app ownership and redirect URI.
- PostgreSQL version, backup encryption and key ownership.
- Session idle/max lifetime and account deletion/anonymisation retention.
- Initial limits: total users, daily submissions, group members, deck size/card count, concurrent games
  and room participants.
- Whether public decks are manually approved in the first pilot.

## Implementation gates

The next service slice must not start until at least the DNS/TLS path, off-VM backup and server security
owner are chosen. Public access must not start until all six unresolved prerequisites are complete.
