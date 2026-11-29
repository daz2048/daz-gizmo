# Data-access request to Gizmo

Send via **https://app.gizmo.ai/settings/contact** (the help centre's contact route). Fill in the placeholders. Keep a copy of the
date sent and any reference number.

---

**Subject:** Request for a copy of my data (decks, cards, images, review history)

Hello,

I am a Gizmo user (account email: `<your account email>`, username: `<your username>`).

Under my data-access and portability rights (UK GDPR / EU GDPR, Articles 15 and 20), please provide a **copy of all personal data and
user-created content** associated with my account, in a structured, commonly used, machine-readable format (JSON or CSV preferred). In particular:

1. All decks, folders and **every card I created** (all card types: Q&A, multi-select, fill-the-blanks, order items, match pairs,
   true/false and image questions), including highlighted words/blanks and formatting.
2. Images and other media attached to my cards.
3. My study/review history and spaced-repetition scheduling data per card, if held.
4. My notes, if any.

I have more than 2000 custom cards and the app currently only offers a per-deck PDF print, which is not a usable export.

Please confirm receipt and let me know the expected timeframe (one month under the GDPR). If you need to verify my identity, tell me
how and I will do so from the account email.

Thank you,
`<your name>`

---

## Notes

- Do not include passwords or tokens in the message.
- If Gizmo replies with a file, put it in `data/raw/gizmo-official/` (gitignored), then run it through `export:normalize` with a mapper for that format
  and cross-check it against the Track C bundle with `export:verify`.
