# ADR 0002 — FSRS via ts-fsrs v6 behind a flat `Schedule`

**Status:** accepted · **Date:** 2026-11-29

## Context

We want modern spaced repetition. `ts-fsrs` v6 is a redesign: async `DefaultScheduler()` (FSRS-7 by default), `Date`-based cards with fields
such as `stabilityFast`, `scheduledDays`, `learningStep`; the old v5 `fsrs()` / `createEmptyCard()` API shown in many docs no longer exists.

## Decision

Wrap the library in `packages/core/src/scheduler` (`createScheduler()` → `newSchedule`, `review`, `preview`, `retrievability`) and persist our own flat,
JSON-friendly `Schedule` (epoch-ms timestamps) rather than the library's card. Conversion happens only at the wrapper boundary.

## Consequences

- The stored shape is stable even if the library or FSRS model version changes; swapping algorithms is local to the wrapper.
- The wrapper's boundary is loosely typed (v6 generic types disagree about `stabilityFast`) and is covered by behaviour tests instead.
- The unit of scheduling is the card; blanks are chosen per review by progressive blanking (see `docs/04-study-engine.md`).
