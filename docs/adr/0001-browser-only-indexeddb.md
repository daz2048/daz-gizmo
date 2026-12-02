# ADR 0001 — Browser-only app with IndexedDB

**Status:** accepted · **Date:** 2026-11-29 · **Partly amended by:** [ADR 0010](0010-optional-social-self-hosted.md) (proposed: an opt-in Social feature on a self-hosted VM; the default app stays browser-only)

## Context

Single user, one PC, private, no sharing. A server adds hosting, auth and security surface with no benefit.

## Decision

React SPA with all data in IndexedDB (via Dexie). No backend.

## Consequences

- Data lives in one browser profile and can be wiped → fixed origin (`localhost:5173`, `strictPort`), `navigator.storage.persist()`,
  first-class JSON backup/restore (File System Access API), backup-age banner, restore e2e test.
- No cross-device sync (explicit non-goal). If needed later, the `ExportBundle` backup is the migration path.
- Future AI features are BYOK from the browser; no proxy.

## Alternatives considered

Local-first Fastify + SQLite (more robust storage, but a process to run); Next.js full-stack (overkill).
