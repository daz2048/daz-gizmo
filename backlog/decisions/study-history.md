# Study history decisions

Recorded on 2026-12-01. Implementation: [B27 — Study history](../done/B27-study-history.md).

## Decisions

- **Sessions are worked out, not saved.** A gap of more than 30 minutes starts a new session. There's no database or backup format change, and history you already have groups the same way.
- **Restudying counts as normal reviews:** answers are logged, cards are rescheduled and the streak counts them. A restudy within 30 minutes joins the same session, so its mistakes clear.
- **Release (original plan):** version 0.28.0, with a CHANGELOG entry for PR #28.
- **Translations:** the new text shows in English in the other five languages for now ([B22](../to-do/B22-translation-review-and-completion.md)). "Study history" itself keeps its existing translations.

## Release correction after syncing main

Version 0.28.0 and PR #28 shipped the Social plan, and 0.29.0 / PR #29 shipped Search. Study history now targets **0.30.0 / PR #30**.
Its backlog ID is **B27** because B25 and B26 were allocated on main. The release and PR number must be checked again before opening a PR.
