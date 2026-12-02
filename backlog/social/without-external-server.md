# What Social can do without an external server

## Short answer

No in-app GitHub login, private account, friends graph, private leaderboard, group membership, server
challenge result or live room can be delivered by GitHub Pages alone.

The practical no-server product is **local sharing plus a reviewed public catalogue**.

## Practical now

| Capability                                | Without server                  | Notes                                                                                                                                           |
| ----------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Progress-card image                       | **Yes**                         | Generate on-device; Web Share or download. Implemented in the current worktree.                                                                 |
| Native deck file                          | **Yes**                         | Export selected content-only Studyfox JSON and import through the normal preview. Implemented in the current worktree.                          |
| Anki/CSV/text deck exchange               | **Yes**                         | Already supported as ordinary file formats.                                                                                                     |
| Deterministic local challenge file        | **Partly**                      | A challenge package can be generated and opened by another device, but no central invitation, expiry, authoritative score or comparison exists. |
| Public curated deck catalogue             | **Yes, with review**            | User prepares a file and submits it for maintainer review; a reviewed change adds it to static site data.                                       |
| Public profile card/aggregate leaderboard | **Only static snapshots**       | Generated files can be published in a batch, but there is no verified author, private audience or automatic refresh.                            |
| Private friend/group decks                | **No**                          | A public repo cannot authorise per-viewer access.                                                                                               |
| Report/block/mute                         | **Only public-review workflow** | GitHub reports can remove/close public contributions; there is no app-level friend or content relationship.                                     |
| Realtime game                             | **No reliable version**         | A WebRTC prototype could be investigated, but it still needs signalling/discovery and has poor moderation and reconnection properties.          |

## Would deck sharing through a pull request work?

Yes for a small, maintainer-curated public catalogue; no for everyday friend-to-friend sharing.

### Feasible PR flow

1. A user opens the app and creates a content-only Studyfox deck file.
2. The user opens a dedicated GitHub issue or PR form and attaches the file.
3. A maintainer or repository Action validates the schema, limits, unsafe URLs/media and duplicated IDs.
4. The maintainer reviews rights to the material, quality and privacy.
5. An approved contribution is copied into a controlled `public-decks/` source area.
6. The existing catalogue build emits static content for Pages.
7. Other users preview and import it locally.

This gives:

- a public, attributed submission;
- a reproducible Git history;
- maintainer review;
- report/removal through GitHub;
- no runtime server and no new paid service.

It does **not** give:

- private, unlisted or friends-only visibility;
- anonymous use without a GitHub account;
- a smooth in-app publisher;
- automatic acceptance;
- version comments owned by the publisher without exposing the file;
- deleting information from prior Git history;
- a way for arbitrary users to target a fork or branch without extra instructions;
- capacity for a general public marketplace.

### UX cost and abuse risk

- The user leaves Studyfox for GitHub, creates an account if necessary and learns enough Git/GitHub to
  submit a file.
- A non-technical user cannot safely be told to push a branch directly from browser JavaScript.
- GitHub Actions triggered by untrusted public submissions must not write secrets, deploy automatically
  or accept arbitrary executable files.
- Decks need review for personal data, copyrighted/private Gizmo material and malicious markdown/media.
- A PR is therefore a **curation pipeline**, not a social network publishing feature.

## What a PR-based catalogue does not satisfy

It satisfies only public deck browsing and public attribution. It does not satisfy the following from the
server-backed target list:

- in-app GitHub sign-in and profile;
- private account/settings;
- friends/following;
- private or friend-only leaderboard;
- private/friends-only/group-only decks;
- private study groups;
- server-recorded async challenge results;
- live WebSocket games;
- server-backed account export/deletion.

## Recommendation

Keep the local files as the zero-infrastructure foundation. Add a maintainer-reviewed public deck
contribution path only if a small number of curated contributions is expected. Do not represent that path
as a public marketplace or in-app social system.

Use the VM API for the authenticated/private target. A PR workflow and server-backed publishing can
coexist: contributors publish public content through review, while private/friend/group audiences use the
authenticated service.
