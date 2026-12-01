# B23 — Mobile follow-ups: moving cards to a phone, gestures and navigation

**Status:** To do (planned, nothing built) · **Priority:** P3 · **Size:** M · **Depends on:** none · **Related:** [B12](../partially-done/B12-automatic-backups-and-restore-safety.md) (backup files are how cards reach a phone today), [B18](B18-offline-awareness.md) (offline indicator and popups)

**Pick-up contract.** Read [AGENTS.md](../../AGENTS.md). `npm run verify` stays green. Never commit or push without explicit approval.

The first mobile PR made the app usable on a phone: 44 px touch targets, 16 px fields, a study screen that leaves the room to the card with a sticky
action bar, an installable manifest and an offline service worker (see [09-github-pages.md](../../docs/09-github-pages.md#phones-install-and-offline)).
What it left out, to be decided from real phone use:

1. **Getting cards onto the phone.** Data is per origin and there is no sync, so a phone starts empty. Today: Home file import, Public decks, or
   Restore of a backup. Options: a share-sheet friendly backup (Web Share API with a file), a QR/air-drop walkthrough in the empty state, or a
   documented "save the backup to iCloud Drive/Google Drive, open it here" flow.
2. **Study gestures.** Swipe to grade flashcards (right good, left again) and tap-to-flip, behind a Settings switch, with the buttons still there.
3. **Bottom tab bar** (Home, Decks, Study, Search) instead of the slide-in menu below `md`.
4. **Study header menu.** Collapse Style, Undo and End session into one "more" menu on phones.
5. **Keyboard handling.** Scroll the typing field above the on-screen keyboard with `visualViewport` where the sticky bar is not enough.
6. **Real-device pass.** iOS Safari and Android Chrome with the published site: install, offline, storage persistence after a week unused.
