import { gizmoV1Mapper } from './gizmo-v1.ts';
import { simpleCsvMapper } from './simple-csv.ts';
import type { GizmoMapper } from './types.ts';

/** Order matters: the first mapper whose `detect()` returns true wins. */
export const MAPPERS: GizmoMapper[] = [gizmoV1Mapper, simpleCsvMapper];

export * from './types.ts';
