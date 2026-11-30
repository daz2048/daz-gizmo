import type { SqlJsStatic } from 'sql.js';

let loading: Promise<SqlJsStatic> | undefined;

/**
 * Loads SQLite (WebAssembly) once, on first use. In the app the `.wasm` is a build asset served from
 * this origin and sql.js fetches it itself; tests pass the bytes instead.
 */
export function loadSqlJs(wasmBinary?: Uint8Array): Promise<SqlJsStatic> {
  loading ??= (async () => {
    const [{ default: initSqlJs }, { default: wasmUrl }] = await Promise.all([
      import('sql.js'),
      import('sql.js/dist/sql-wasm-browser.wasm?url'),
    ]);
    return initSqlJs(
      wasmBinary
        ? { wasmBinary: wasmBinary as unknown as ArrayBuffer }
        : { locateFile: () => wasmUrl },
    );
  })();
  loading.catch(() => {
    loading = undefined;
  });
  return loading;
}
