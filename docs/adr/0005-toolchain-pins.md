# ADR 0005 — Toolchain pins

**Status:** accepted · **Date:** 2026-11-29

## Context

At scaffold time npm offered TypeScript 7.0.2, but `typescript-eslint` 8.74 declares `typescript >=4.8.4 <6.1.0`; installing both fails with `ERESOLVE`.

## Decision

Pin `typescript` to `~6.0.3` and keep `typescript-eslint`. Do not use `--force`/`--legacy-peer-deps`. Node 26 (`.nvmrc`), ESM everywhere,
`allowImportingTsExtensions` so source can be consumed directly by Vite, Vitest and `tsx` (workspace packages export `src/index.ts`, no build step).

## Consequences

Revisit when `typescript-eslint` supports TypeScript 7. `npm run verify` is the single quality gate: locally, in
[ci.yml](../../.github/workflows/ci.yml) on every PR (added 2026-12-01, once the content policy no longer blocked it) and before every Pages deploy.
