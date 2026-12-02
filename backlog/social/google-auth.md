# Adding Google authentication later

## Assessment

**Difficulty: medium.** It is straightforward technically if the first authentication slice is built
around a provider-neutral identity model. It becomes difficult and risky if GitHub user IDs, usernames or
OAuth flow details are hard-coded throughout the database and API.

Google sign-in requires no change to the Pages/frontend approach: the API still performs the confidential
OAuth/OIDC code exchange and creates the same opaque Studyfox session. It adds another identity provider,
not another database architecture.

## Required design now

Use a stable internal `users.id`. Store provider identities separately:

- `identity_providers` or `user_identities`
- `userId`
- `provider` (`github`, then `google`)
- immutable provider subject/ID
- provider login/display label, updateable
- created/last-login timestamps

Do not use GitHub username or Google email as the Studyfox primary key.

## Google-specific work

1. Register a Google OAuth/OIDC web client and exact API callback URI.
2. Keep the Google client secret on the VM; only the client ID is public.
3. Add authorization-code flow with PKCE, `state` and OIDC `nonce`.
4. Validate the ID token's signature, issuer, audience, expiry and nonce.
5. Request the smallest scope needed for identity, not contacts, Drive or Gmail.
6. Map the verified provider subject to `user_identities` and create/login the internal user.
7. Add the same opaque Studyfox session cookie; do not give Google/GitHub provider tokens to the browser.
8. Define how an existing GitHub user links a Google account.
9. Add provider unlink rules: never unlink the last identity from an account.
10. Add privacy text, account export/deletion coverage and provider-specific tests.

## Account-linking rule

Email alone must never automatically link a GitHub account to a Google account. GitHub verification and
Google verification of similar email addresses are not sufficient evidence to merge user records.

Linking happens only while the user is already signed in. The API starts the second provider flow, proves
the new identity and associates both provider records with the same internal user.

## Scope and privacy

Start with OpenID Connect identity only. The Social app needs a stable subject and optional display
information. It does not need:

- Gmail;
- Drive;
- Contacts;
- Calendar;
- classroom/course data.

If email is stored, document why, keep it out of public profiles and include it in account export/delete.
Prefer not to request or store it unless needed for a product requirement.

## Prerequisites inherited from GitHub

Google does not remove the need for:

- a custom HTTPS domain and approved callback URI;
- a confidential server/client secret;
- opaque sessions and CSRF protection;
- privacy and age decisions;
- moderation, deletion and backup controls.

## Recommended delivery

Ship GitHub first with provider-neutral identity tables and one provider adapter interface. Add Google as a
later focused slice. The Google-only UI is small, but security tests for state/nonce/token validation and
account linking are mandatory.
