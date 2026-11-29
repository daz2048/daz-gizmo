import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const startScript = resolve(import.meta.dirname, '../../../start');
const fixtures: string[] = [];

function runStart(args: string[] = [], extraEnv: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'daz-gizmo-start-test-'));
  fixtures.push(dir);
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(join(dir, 'start'), readFileSync(startScript));
  writeFileSync(join(dir, '.nvmrc'), `${process.versions.node.split('.')[0]}\n`);
  writeFileSync(join(dir, 'package.json'), '{"version":"0.0.0"}\n');

  const executable = (name: string, contents: string) =>
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${contents}\n`, { mode: 0o755 });
  executable(
    'node',
    `if [[ "\${1:-}" == "-e" && "\${2:-}" == *'node:net'* ]]; then
  exit "\${MOCK_BUSY:-0}"
fi
exec "$REAL_NODE" "$@"`,
  );
  executable(
    'npm',
    `if [[ "\${1:-}" == "--version" ]]; then echo "test"; exit 0; fi
if [[ "\${1:-}" == "install" ]]; then mkdir -p node_modules; exit 0; fi
printf '%s\\n' "$@" > "$MOCK_NPM_ARGS"
printf '%s' "\${BROWSER:-}" > "$MOCK_BROWSER"`,
  );
  executable('uname', 'if [[ "$1" == "-s" ]]; then echo "$MOCK_OS"; else echo test; fi');
  for (const opener of ['open', 'xdg-open']) {
    executable(
      opener,
      `printf '%s\\n' "${opener}" "$@" > "$MOCK_OPEN_ARGS"
exit "\${MOCK_OPEN_FAIL:-0}"`,
    );
  }

  const env = {
    ...process.env,
    PATH: `${bin}${delimiter}${process.env.PATH}`,
    REAL_NODE: process.execPath,
    MOCK_NPM_ARGS: join(dir, 'npm-args'),
    MOCK_BROWSER: join(dir, 'browser'),
    MOCK_OPEN_ARGS: join(dir, 'open-args'),
    MOCK_OS: 'Darwin',
    BROWSER: '',
    ...extraEnv,
  };
  const result = spawnSync('bash', [join(dir, 'start'), ...args], {
    cwd: dir,
    env,
    encoding: 'utf8',
  });
  return { dir, result };
}

afterEach(() => {
  for (const dir of fixtures.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('startup browser opening', () => {
  it('starts Vite with automatic opening in the macOS default browser', () => {
    const { dir, result } = runStart();
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(join(dir, 'npm-args'), 'utf8')).toBe(
      'run\ndev\n-w\n@daz-gizmo/web\n--\n--open\n',
    );
    expect(readFileSync(join(dir, 'browser'), 'utf8')).toBe('open');
  });

  it.each([
    [['--', '--no-open'], '--no-open\n'],
    [['--', '--open', '/study', '--port', '5180'], '--open\n/study\n--port\n5180\n'],
  ])('forwards explicit opening options without adding another --open', (args, expected) => {
    const { dir, result } = runStart(args);
    expect(result.status).toBe(0);
    expect(readFileSync(join(dir, 'npm-args'), 'utf8')).toBe(
      `run\ndev\n-w\n@daz-gizmo/web\n--\n${expected}`,
    );
  });

  it('adds automatic opening when forwarding unrelated Vite options', () => {
    const { dir, result } = runStart(['--', '--port', '5180'], { BROWSER: 'none' });
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(join(dir, 'npm-args'), 'utf8')).toBe(
      'run\ndev\n-w\n@daz-gizmo/web\n--\n--open\n--port\n5180\n',
    );
    expect(readFileSync(join(dir, 'browser'), 'utf8')).toBe('none');
  });

  it.each([
    ['Darwin', 'open'],
    ['Linux', 'xdg-open'],
  ])('opens the occupied URL on %s and reports the conflict', (os, opener) => {
    const { dir, result } = runStart([], { MOCK_BUSY: '1', MOCK_OS: os });
    expect(result.status).toBe(1);
    expect(readFileSync(join(dir, 'open-args'), 'utf8')).toBe(`${opener}\nhttp://localhost:5173\n`);
    expect(result.stderr).toContain('its owner may not be daz-gizmo');
  });

  it('reports an opener failure without hiding the port conflict', () => {
    const { result } = runStart([], { MOCK_BUSY: '1', MOCK_OPEN_FAIL: '1' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Could not open http://localhost:5173');
    expect(result.stderr).toContain('port 5173 is in use');
  });

  it('respects BROWSER=none when the port is occupied', () => {
    const { dir, result } = runStart([], { MOCK_BUSY: '1', BROWSER: 'none' });
    expect(result.status).toBe(1);
    expect(() => readFileSync(join(dir, 'open-args'))).toThrow();
  });

  it('keeps help side-effect free', () => {
    const { dir, result } = runStart(['-h']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('--no-open');
    expect(() => readFileSync(join(dir, 'npm-args'))).toThrow();
    expect(() => readFileSync(join(dir, 'open-args'))).toThrow();
  });
});
