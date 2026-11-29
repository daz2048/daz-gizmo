# ADR 0005 — Toolchain pins

**Status:** accepted · **Date:** 2026-11-29

## Context

At scaffold time npm offered TypeScript 7.0.2, but `typescript-eslint` 8.74 declares `typescript >=4.8.4 <6.1.0`; installing both fails with `ERESOLVE`.

## Decision

Pin `typescript` to `~6.0.3` and keep `typescript-eslint`. Do not use `--force`/`--legacy-peer-deps`. Node 26 (`.nvmrc`), ESM everywhere,
`allowImportingTsExtensions` so source can be consumed directly by Vite, Vitest and `tsx` (workspace packages export `src/index.ts`, no build step).

## Consequences

Revisit when `typescript-eslint` supports TypeScript 7. CI is not defined in-repo for now: creating `.github/workflows/ci.yml` was blocked by the organisation's content
policy, so `npm run verify` is the single local quality gate.
