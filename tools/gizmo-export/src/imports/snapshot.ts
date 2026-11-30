import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { REDACTED, scanForLeaks } from '../redact.ts';

export const SNAPSHOT_SCHEMA = 'daz-gizmo/gizmo-import-snapshot';
export const SNAPSHOT_VERSION = 1;

export type SnapshotResourceKind = 'deck' | 'card' | 'material' | 'media';

export interface SnapshotSourceRecord {
  kind: SnapshotResourceKind;
  gizmoId: string;
  rootGizmoId: string;
  parentGizmoId?: string;
  endpoint: string;
  sourceUpdatedAt?: string;
  value?: unknown;
  binary?: Uint8Array;
  extension?: string;
}

export interface SnapshotResource {
  kind: SnapshotResourceKind;
  gizmoId: string;
  rootGizmoId: string;
  parentGizmoId?: string;
  endpoint: string;
  sourceUpdatedAt?: string;
  contentHash: string;
  bytes: number;
  objectPath: string;
}

export interface SnapshotCounts {
  decks: number;
  cards: number;
  materials: number;
  media: number;
}

export interface SnapshotManifest {
  schema: typeof SNAPSHOT_SCHEMA;
  version: typeof SNAPSHOT_VERSION;
  snapshotId: string;
  scrapedAt: number;
  rootGizmoIds: string[];
  previousSnapshotId?: string;
  counts: SnapshotCounts;
  resources: SnapshotResource[];
}

export interface SnapshotDiff {
  previousSnapshotId: string;
  currentSnapshotId: string;
  added: string[];
  changed: string[];
  removed: string[];
  unchanged: string[];
}

export interface WriteSnapshotOptions {
  importsDir: string;
  snapshotId: string;
  scrapedAt: number;
  rootGizmoIds: string[];
  records: SnapshotSourceRecord[];
  previousSnapshotId?: string;
}

const SNAPSHOT_ID = /^\d{8}-\d{6}$/;

export function resourceKey(resource: Pick<SnapshotResource, 'kind' | 'gizmoId'>): string {
  return `${resource.kind}:${resource.gizmoId}`;
}

export function sha256Bytes(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function sortJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortJson);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, child]) => [key, sortJson(child)]),
  );
}

export function serializeSnapshotValue(value: unknown): Uint8Array {
  const text = `${JSON.stringify(sortJson(value))}\n`;
  return new TextEncoder().encode(text);
}

function assertSafeObject(text: string): void {
  if (text.includes(REDACTED)) {
    throw new Error('Source snapshot contains a redacted value; capture the public content again.');
  }
  const leaks = scanForLeaks(text).filter((kind) => kind === 'jwt' || kind === 'bearer-token');
  if (leaks.length > 0) {
    throw new Error(`Source snapshot contains a possible ${leaks.join(' or ')}.`);
  }
}

export function objectPathFor(hash: string): string {
  return join('objects', hash.slice(0, 2), `${hash}.json`);
}

export function snapshotDir(importsDir: string, snapshotId: string): string {
  return join(importsDir, 'snapshots', snapshotId);
}

export function manifestPath(importsDir: string, snapshotId: string): string {
  return join(snapshotDir(importsDir, snapshotId), 'manifest.json');
}

function countsOf(resources: SnapshotResource[]): SnapshotCounts {
  const counts: SnapshotCounts = { decks: 0, cards: 0, materials: 0, media: 0 };
  for (const resource of resources) {
    if (resource.kind === 'deck') counts.decks++;
    else if (resource.kind === 'card') counts.cards++;
    else if (resource.kind === 'material') counts.materials++;
    else counts.media++;
  }
  return counts;
}

function validateRecord(record: SnapshotSourceRecord): void {
  if (!record.gizmoId) throw new Error('Snapshot resource is missing its Gizmo id.');
  if (!record.rootGizmoId) throw new Error(`Snapshot resource ${record.gizmoId} has no root id.`);
  if (!record.endpoint) throw new Error(`Snapshot resource ${record.gizmoId} has no endpoint.`);
  if ((record.value === undefined) === (record.binary === undefined)) {
    throw new Error(`Snapshot resource ${record.gizmoId} needs exactly one value or binary body.`);
  }
  if (record.binary && (!record.extension || !/^[a-z0-9]{1,8}$/.test(record.extension))) {
    throw new Error(`Snapshot resource ${record.gizmoId} needs a safe file extension.`);
  }
}

async function writeObjectIfMissing(
  importsDir: string,
  relativePath: string,
  bytes: Uint8Array,
): Promise<void> {
  const path = join(importsDir, relativePath);
  try {
    const existing = await readFile(path);
    if (!existing.equals(Buffer.from(bytes))) {
      throw new Error(`Content-addressed snapshot object mismatch: ${relativePath}`);
    }
    return;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes, { flag: 'wx' });
}

export async function writeSnapshot(options: WriteSnapshotOptions): Promise<SnapshotManifest> {
  if (!SNAPSHOT_ID.test(options.snapshotId)) {
    throw new Error(`Invalid snapshot id "${options.snapshotId}" (expected yyyymmdd-hhmmss)`);
  }
  const rootIds = [...new Set(options.rootGizmoIds)].sort();
  if (rootIds.length === 0) throw new Error('A source snapshot needs at least one root deck id.');

  const byKey = new Map<string, SnapshotResource>();
  for (const record of options.records) {
    validateRecord(record);
    const key = resourceKey(record);
    if (byKey.has(key)) throw new Error(`Duplicate snapshot resource ${key}`);
    const bytes = record.binary ?? serializeSnapshotValue(record.value);
    if (!record.binary) assertSafeObject(new TextDecoder().decode(bytes));
    const contentHash = sha256Bytes(bytes);
    if (record.kind === 'media' && record.gizmoId !== contentHash) {
      throw new Error(`Media resource ${record.gizmoId} does not match its content hash.`);
    }
    const objectPath =
      record.binary !== undefined && record.extension
        ? join('media', `${contentHash}.${record.extension}`)
        : objectPathFor(contentHash);
    await writeObjectIfMissing(options.importsDir, objectPath, bytes);
    byKey.set(key, {
      kind: record.kind,
      gizmoId: record.gizmoId,
      rootGizmoId: record.rootGizmoId,
      ...(record.parentGizmoId ? { parentGizmoId: record.parentGizmoId } : {}),
      endpoint: record.endpoint,
      ...(record.sourceUpdatedAt ? { sourceUpdatedAt: record.sourceUpdatedAt } : {}),
      contentHash,
      bytes: bytes.byteLength,
      objectPath,
    });
  }

  const resources = [...byKey.values()].sort((a, b) =>
    resourceKey(a).localeCompare(resourceKey(b)),
  );
  const manifest: SnapshotManifest = {
    schema: SNAPSHOT_SCHEMA,
    version: SNAPSHOT_VERSION,
    snapshotId: options.snapshotId,
    scrapedAt: options.scrapedAt,
    rootGizmoIds: rootIds,
    ...(options.previousSnapshotId ? { previousSnapshotId: options.previousSnapshotId } : {}),
    counts: countsOf(resources),
    resources,
  };
  const path = manifestPath(options.importsDir, options.snapshotId);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });
  return manifest;
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

export function parseSnapshotManifest(input: unknown): SnapshotManifest {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Snapshot manifest must be an object.');
  }
  const raw = input as Record<string, unknown>;
  if (raw['schema'] !== SNAPSHOT_SCHEMA || raw['version'] !== SNAPSHOT_VERSION) {
    throw new Error('Unsupported Gizmo snapshot schema or version.');
  }
  if (!isString(raw['snapshotId']) || !SNAPSHOT_ID.test(raw['snapshotId'])) {
    throw new Error('Snapshot manifest has an invalid snapshotId.');
  }
  if (!Number.isInteger(raw['scrapedAt']) || (raw['scrapedAt'] as number) < 0) {
    throw new Error('Snapshot manifest has an invalid scrapedAt timestamp.');
  }
  if (
    !Array.isArray(raw['rootGizmoIds']) ||
    raw['rootGizmoIds'].length === 0 ||
    !raw['rootGizmoIds'].every(isString)
  ) {
    throw new Error('Snapshot manifest needs rootGizmoIds.');
  }
  if (!raw['counts'] || typeof raw['counts'] !== 'object' || Array.isArray(raw['counts'])) {
    throw new Error('Snapshot manifest needs counts.');
  }
  if (!Array.isArray(raw['resources'])) throw new Error('Snapshot manifest needs resources.');

  const resources = raw['resources'].map((item, index) => parseResource(item, index));
  const manifest = {
    schema: SNAPSHOT_SCHEMA,
    version: SNAPSHOT_VERSION,
    snapshotId: raw['snapshotId'],
    scrapedAt: raw['scrapedAt'] as number,
    rootGizmoIds: [...raw['rootGizmoIds']],
    ...(isString(raw['previousSnapshotId'])
      ? { previousSnapshotId: raw['previousSnapshotId'] }
      : {}),
    counts: parseCounts(raw['counts'] as Record<string, unknown>),
    resources,
  } satisfies SnapshotManifest;
  const duplicate = manifest.resources.find(
    (resource, index) =>
      manifest.resources.findIndex((other) => resourceKey(other) === resourceKey(resource)) !==
      index,
  );
  if (duplicate) throw new Error(`Duplicate snapshot resource ${resourceKey(duplicate)}`);
  return manifest;
}

function parseCounts(raw: Record<string, unknown>): SnapshotCounts {
  const fields = ['decks', 'cards', 'materials', 'media'] as const;
  for (const field of fields) {
    if (!Number.isInteger(raw[field]) || (raw[field] as number) < 0) {
      throw new Error(`Snapshot count ${field} must be a non-negative integer.`);
    }
  }
  return {
    decks: raw['decks'] as number,
    cards: raw['cards'] as number,
    materials: raw['materials'] as number,
    media: raw['media'] as number,
  };
}

function parseResource(input: unknown, index: number): SnapshotResource {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error(`Snapshot resource ${index} must be an object.`);
  }
  const raw = input as Record<string, unknown>;
  const kind = raw['kind'];
  if (kind !== 'deck' && kind !== 'card' && kind !== 'material' && kind !== 'media') {
    throw new Error(`Snapshot resource ${index} has an invalid kind.`);
  }
  for (const field of ['gizmoId', 'rootGizmoId', 'endpoint', 'contentHash', 'objectPath']) {
    if (!isString(raw[field]) || !raw[field]) {
      throw new Error(`Snapshot resource ${index} needs ${field}.`);
    }
  }
  if (!Number.isInteger(raw['bytes']) || (raw['bytes'] as number) < 0) {
    throw new Error(`Snapshot resource ${index} has invalid bytes.`);
  }
  if (raw['parentGizmoId'] !== undefined && !isString(raw['parentGizmoId'])) {
    throw new Error(`Snapshot resource ${index} has an invalid parentGizmoId.`);
  }
  if (raw['sourceUpdatedAt'] !== undefined && !isString(raw['sourceUpdatedAt'])) {
    throw new Error(`Snapshot resource ${index} has an invalid sourceUpdatedAt.`);
  }
  return {
    kind,
    gizmoId: raw['gizmoId'] as string,
    rootGizmoId: raw['rootGizmoId'] as string,
    ...(raw['parentGizmoId'] ? { parentGizmoId: raw['parentGizmoId'] as string } : {}),
    endpoint: raw['endpoint'] as string,
    ...(raw['sourceUpdatedAt'] ? { sourceUpdatedAt: raw['sourceUpdatedAt'] as string } : {}),
    contentHash: raw['contentHash'] as string,
    bytes: raw['bytes'] as number,
    objectPath: raw['objectPath'] as string,
  };
}

export async function readSnapshotManifest(
  importsDir: string,
  snapshotId: string,
): Promise<SnapshotManifest> {
  return parseSnapshotManifest(
    JSON.parse(await readFile(manifestPath(importsDir, snapshotId), 'utf8')),
  );
}

export function diffSnapshots(previous: SnapshotManifest, current: SnapshotManifest): SnapshotDiff {
  const before = new Map(previous.resources.map((resource) => [resourceKey(resource), resource]));
  const after = new Map(current.resources.map((resource) => [resourceKey(resource), resource]));
  const added: string[] = [];
  const changed: string[] = [];
  const removed: string[] = [];
  const unchanged: string[] = [];
  for (const [key, resource] of before) {
    const next = after.get(key);
    if (!next) removed.push(key);
    else if (next.contentHash !== resource.contentHash) changed.push(key);
    else unchanged.push(key);
  }
  for (const key of after.keys()) if (!before.has(key)) added.push(key);
  const sort = (items: string[]) => items.sort();
  return {
    previousSnapshotId: previous.snapshotId,
    currentSnapshotId: current.snapshotId,
    added: sort(added),
    changed: sort(changed),
    removed: sort(removed),
    unchanged: sort(unchanged),
  };
}

export async function verifySnapshot(
  importsDir: string,
  manifest: SnapshotManifest,
): Promise<void> {
  const known = new Set(manifest.resources.map(resourceKey));
  const expectedCounts = countsOf(manifest.resources);
  for (const field of ['decks', 'cards', 'materials', 'media'] as const) {
    if (manifest.counts[field] !== expectedCounts[field]) {
      throw new Error(`Snapshot ${field} count is stale.`);
    }
  }
  for (const resource of manifest.resources) {
    const path = join(importsDir, resource.objectPath);
    const bytes = await readFile(path);
    if (bytes.byteLength !== resource.bytes) {
      throw new Error(`Snapshot object ${resource.objectPath} has the wrong size.`);
    }
    if (sha256Bytes(bytes) !== resource.contentHash) {
      throw new Error(`Snapshot object ${resource.objectPath} has the wrong hash.`);
    }
    if (
      resource.parentGizmoId &&
      resource.kind !== 'media' &&
      !known.has(`deck:${resource.parentGizmoId}`) &&
      !known.has(`material:${resource.parentGizmoId}`)
    ) {
      throw new Error(`Snapshot resource ${resourceKey(resource)} is missing its parent.`);
    }
  }
}

export async function listSnapshotIds(importsDir: string): Promise<string[]> {
  try {
    return (await readdir(join(importsDir, 'snapshots')))
      .filter((name) => SNAPSHOT_ID.test(name))
      .sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

export async function objectExists(
  importsDir: string,
  resource: SnapshotResource,
): Promise<boolean> {
  try {
    await stat(join(importsDir, resource.objectPath));
    return true;
  } catch {
    return false;
  }
}
