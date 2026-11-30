import type { ExportBundle } from '@julia-studyfox/core';
import type { RawResponse } from '../../capture.ts';
import type { Shape } from '../../redact.ts';
import type { MediaEntry } from '../../media/download.ts';

/** Something a mapper could not (fully) convert. It is reported, never silently dropped. */
export interface UnmappedItem {
  endpoint: string;
  /** Key path inside the response body. */
  path: string;
  reason: string;
  gizmoId?: string;
  /** Type skeleton only; response content never goes into reports. */
  shape?: Shape;
}

export interface MapContext {
  /** When the data was scraped; used for origin.scrapedAt and as the default timestamp. */
  scrapedAt: number;
  /** Looks up a downloaded image by its URL (signature params ignored). */
  resolveMedia(url: string): MediaEntry | undefined;
}

export interface MapResult {
  bundle: Partial<ExportBundle>;
  unmapped: UnmappedItem[];
}

export interface GizmoMapper {
  name: string;
  detect(responses: RawResponse[]): boolean;
  map(responses: RawResponse[], ctx: MapContext): MapResult;
}
