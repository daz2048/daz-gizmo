import type { BrowserContext, Request, Response, Route } from 'playwright';
import { vi } from 'vitest';

type Handler = (arg: unknown) => unknown;

/**
 * A request object that only exposes method/url/resourceType. Touching anything else (post data,
 * headers, ...) throws, which proves the tool never reads request bodies or credentials.
 */
function guardedRequest(method: string, url: string, resourceType: string): Request {
  const allowed: Record<string, () => string> = {
    method: () => method,
    url: () => url,
    resourceType: () => resourceType,
  };
  return new Proxy(allowed, {
    get(target, prop) {
      const fn = target[String(prop)];
      if (fn) return fn;
      throw new Error(`request.${String(prop)}() must never be used`);
    },
  }) as unknown as Request;
}

/** Minimal stand-in for a Playwright BrowserContext: no browser is ever launched. */
export function fakeContext() {
  const listeners = new Map<string, Handler[]>();
  let routeHandler: ((route: Route) => Promise<void>) | undefined;
  const page = {
    goto: vi.fn(async (_url: string, _options?: unknown) => ({ status: () => 200 })),
    on: vi.fn(),
    evaluate: vi.fn(async () => ({ title: '', text: '' })),
    url: () => 'https://app.gizmo.ai/',
  };
  const emit = (event: string, arg: unknown) =>
    Promise.all((listeners.get(event) ?? []).map((h) => h(arg)));
  const route = vi.fn(async (_pattern: string, handler: (route: Route) => Promise<void>) => {
    routeHandler = handler;
  });
  const context = {
    route,
    on: (event: string, handler: Handler) =>
      listeners.set(event, [...(listeners.get(event) ?? []), handler]),
    once: (event: string, handler: Handler) =>
      listeners.set(event, [...(listeners.get(event) ?? []), handler]),
    off: (event: string, handler: Handler) =>
      listeners.set(
        event,
        (listeners.get(event) ?? []).filter((h) => h !== handler),
      ),
    pages: () => [page],
    newPage: async () => page,
    close: vi.fn(async () => {
      await emit('close', undefined);
    }),
  } as unknown as BrowserContext & { close: ReturnType<typeof vi.fn> };
  return {
    context,
    page,
    route,
    /** Simulates the page issuing a request through the installed route handler (if any). */
    request: async (method: string, url: string, resourceType: string) => {
      const routed = {
        request: () => guardedRequest(method, url, resourceType),
        continue: vi.fn(async () => undefined),
        abort: vi.fn(async () => undefined),
      };
      await routeHandler?.(routed as unknown as Route);
      return routed;
    },
    /** Simulates the browser's `request` event. */
    emitRequest: (method: string, url: string, resourceType = 'fetch') =>
      emit('request', guardedRequest(method, url, resourceType)),
    respond: (response: unknown) => emit('response', response as Response),
    listenerCount: (event: string) => (listeners.get(event) ?? []).length,
  };
}

export const jsonResponse = (
  url: string,
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
  method = 'GET',
) => ({
  url: () => url,
  status: () => status,
  headers: () => ({ 'content-type': 'application/json', ...headers }),
  request: () => ({ method: () => method }),
  text: async () => JSON.stringify(body),
});
