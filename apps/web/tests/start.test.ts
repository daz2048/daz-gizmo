import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const repoRoot = resolve(import.meta.dirname, '../../..');
const startScript = join(repoRoot, 'start-gizmo.sh');
const fixtures: string[] = [];

function runStart(
  args: string[] = [],
  extraEnv: Record<string, string> = {},
  attached = true,
  input = '',
) {
  const dir = mkdtempSync(join(tmpdir(), 'julia-studyfox-start-test-'));
  fixtures.push(dir);
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(join(dir, 'start-gizmo.sh'), readFileSync(startScript), { mode: 0o755 });
  writeFileSync(
    join(dir, 'bootstrap'),
    `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$MOCK_BOOTSTRAP_ARGS"
exit "\${MOCK_BOOTSTRAP_FAIL:-0}"
`,
    { mode: 0o755 },
  );
  for (const sub of ['scripts/dev-service', 'scripts/lib', 'scripts/bootstrap']) {
    cpSync(join(repoRoot, sub), join(dir, sub), { recursive: true });
  }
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
printf '%s' "\${BROWSER:-}" > "$MOCK_BROWSER"
if [[ "\${MOCK_SERVE:-0}" == 1 ]]; then echo "  Local:   http://localhost:5173/"; exec sleep 300; fi`,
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
    MOCK_BOOTSTRAP_ARGS: join(dir, 'bootstrap-args'),
    MOCK_OS: 'Darwin',
    BROWSER: '',
    ...extraEnv,
  };
  const result = spawnSync(
    'bash',
    [join(dir, 'start-gizmo.sh'), ...(attached ? ['--foreground'] : []), ...args],
    {
      cwd: dir,
      env,
      encoding: 'utf8',
      input,
    },
  );
  return { dir, result };
}

afterEach(() => {
  for (const dir of fixtures.splice(0)) {
    // A background test may have left a service behind; stop it before deleting its directory.
    spawnSync('bash', [join(dir, 'start-gizmo.sh'), 'stop'], { cwd: dir, env: process.env });
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('startup browser opening', () => {
  it('starts Vite with automatic opening in the macOS default browser', () => {
    const { dir, result } = runStart();
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(join(dir, 'npm-args'), 'utf8')).toBe(
      'run\ndev\n-w\n@julia-studyfox/web\n--\n--open\n',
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
      `run\ndev\n-w\n@julia-studyfox/web\n--\n${expected}`,
    );
  });

  it('adds automatic opening when forwarding unrelated Vite options', () => {
    const { dir, result } = runStart(['--', '--port', '5180'], { BROWSER: 'none' });
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(join(dir, 'npm-args'), 'utf8')).toBe(
      'run\ndev\n-w\n@julia-studyfox/web\n--\n--open\n--port\n5180\n',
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
    expect(result.stderr).toContain('its owner may not be julia-studyfox');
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

  it('offers bootstrap interactively but continues when declined', () => {
    const { dir, result } = runStart([], { DAZ_BOOTSTRAP_PROMPT: 'always' }, true, 'n\n');
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('bootstrap new');
    expect(result.stderr).toContain('Run ./bootstrap now?');
    expect(() => readFileSync(join(dir, 'bootstrap-args'))).toThrow();
  });

  it('runs bootstrap when the interactive offer is accepted', () => {
    const { dir, result } = runStart([], { DAZ_BOOTSTRAP_PROMPT: 'always' }, true, 'y\n');
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(join(dir, 'bootstrap-args'), 'utf8')).toBe('\n');
  });

  it('never offers bootstrap from the service prepare path', () => {
    const { dir, result } = runStart(
      ['--prepare'],
      { DAZ_BOOTSTRAP_PROMPT: 'always' },
      false,
      'y\n',
    );
    expect(result.status, result.stderr).toBe(0);
    expect(() => readFileSync(join(dir, 'bootstrap-args'))).toThrow();
  });

  it('runs as a background service that can be inspected and stopped', () => {
    const { dir, result } = runStart(['--', '--no-open'], { MOCK_SERVE: '1' }, false);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('closing this terminal will not stop it');

    const env = {
      ...process.env,
      PATH: `${join(dir, 'bin')}${delimiter}${process.env.PATH}`,
      REAL_NODE: process.execPath,
    };
    const status = spawnSync('bash', [join(dir, 'start-gizmo.sh'), 'status'], {
      cwd: dir,
      env,
      encoding: 'utf8',
    });
    expect(status.status).toBe(0);
    expect(status.stdout).toMatch(/running\s+pid \d+/);

    const log = readFileSync(join(dir, 'data/.run/service/service.log'), 'utf8');
    expect(log).toContain('dev server ready');

    const stop = spawnSync('bash', [join(dir, 'start-gizmo.sh'), 'stop'], {
      cwd: dir,
      env,
      encoding: 'utf8',
    });
    expect(stop.stdout).toContain('stopped');
    const after = spawnSync('bash', [join(dir, 'start-gizmo.sh'), 'status'], {
      cwd: dir,
      env,
      encoding: 'utf8',
    });
    expect(after.status).toBe(3);
  });
});

function bootstrapFixture() {
  const dir = mkdtempSync(join(tmpdir(), 'julia-studyfox-bootstrap-test-'));
  fixtures.push(dir);
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(join(dir, 'bootstrap'), readFileSync(join(repoRoot, 'bootstrap')), { mode: 0o755 });
  writeFileSync(join(dir, 'start-gizmo.sh'), '#!/usr/bin/env bash\n', { mode: 0o755 });
  for (const sub of ['scripts/lib', 'scripts/bootstrap']) {
    cpSync(join(repoRoot, sub), join(dir, sub), { recursive: true });
  }
  writeFileSync(join(dir, '.nvmrc'), `${process.versions.node.split('.')[0]}\n`);
  writeFileSync(join(dir, 'package.json'), '{"version":"0.0.0"}\n');

  const executable = (name: string, contents: string) =>
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${contents}\n`, { mode: 0o755 });
  executable(
    'node',
    `if [[ "\${1:-}" == "scripts/bootstrap/verify-browsers.mjs" ]]; then
  if [[ -f "$MOCK_LINUX_LIBS" ]]; then exit 0; fi
  echo "Host system is missing dependencies to run browsers" >&2
  exit 1
fi
exec "$REAL_NODE" "$@"`,
  );
  executable(
    'npm',
    `if [[ "$1" == "--version" ]]; then echo "test"; exit 0; fi
if [[ "$1" == "install" ]]; then
  mkdir -p node_modules/.bin
  touch node_modules/.bin/playwright
  chmod +x node_modules/.bin/playwright
  mkdir -p node_modules/playwright-core
  echo '{"version":"9.9.9"}' > node_modules/playwright-core/package.json
  echo install >> "$MOCK_LOG"
fi`,
  );
  // Stands in for Playwright: --dry-run lists cache dirs; install marks them complete.
  executable(
    'npx',
    `shift 2
if [[ "$1" == "--version" ]]; then echo "Version 9.9.9"; exit 0; fi
if [[ "$2" == "--dry-run" ]]; then
  for b in chromium chromium_headless_shell firefox webkit; do
    printf '%s 1.0 (playwright %s v1)\\n  Install location:    %s/%s-1\\n\\n' "$b" "$b" "$MOCK_PW" "$b"
  done
  exit 0
fi
if [[ "$1" == "install-deps" ]]; then
  echo "playwright $*" >> "$MOCK_LOG"
  touch "$MOCK_LINUX_LIBS"
  exit 0
fi
shift
echo "playwright install $*" >> "$MOCK_LOG"
for b in "$@"; do
  if [[ "$b" == --with-deps ]]; then continue; fi
  mkdir -p "$MOCK_PW/$b-1" && touch "$MOCK_PW/$b-1/INSTALLATION_COMPLETE"
  if [[ "$b" == chromium ]]; then
    mkdir -p "$MOCK_PW/chromium_headless_shell-1" && touch "$MOCK_PW/chromium_headless_shell-1/INSTALLATION_COMPLETE"
  fi
done`,
  );
  executable('uname', 'if [[ "$1" == "-s" ]]; then echo "${MOCK_OS:-Linux}"; else echo test; fi');

  const log = join(dir, 'log');
  const env = {
    ...process.env,
    PATH: `${bin}${delimiter}${process.env.PATH}`,
    MOCK_LOG: log,
    MOCK_PW: join(dir, 'pw'),
    MOCK_LINUX_LIBS: join(dir, 'linux-libs'),
    REAL_NODE: process.execPath,
    MOCK_OS: 'Darwin',
    // Keeps the gizmo alias step away from the developer's real shell startup file.
    SHELL: '/bin/zsh',
    ZDOTDIR: dir,
  };
  const run = (args: string[] = [], extraEnv: Record<string, string> = {}) =>
    spawnSync('bash', [join(dir, 'bootstrap'), ...args], {
      cwd: dir,
      env: { ...env, ...extraEnv },
      encoding: 'utf8',
    });
  const calls = () => {
    try {
      return readFileSync(log, 'utf8');
    } catch {
      return '';
    }
  };
  const markerPath = () => join(dir, 'node_modules/.julia-studyfox-bootstrap.json');
  const rcPath = join(dir, '.zshrc');
  return { run, calls, markerPath, rcPath };
}

describe('bootstrap', () => {
  it('--check changes nothing and exits 2 when setup is missing', () => {
    const { run, calls } = bootstrapFixture();
    const result = run(['--check']);
    expect(result.status, result.stderr).toBe(2);
    expect(result.stdout).toContain('npm install needed (node_modules is missing)');
    expect(calls()).toBe('');
  });

  it('installs dependencies and all three browser engines by default', () => {
    const { run, calls, rcPath } = bootstrapFixture();
    const result = run();
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(rcPath, 'utf8')).toContain(`alias gizmo=${dirname(rcPath)}/start-gizmo.sh`);
    expect(calls()).toBe('install\nplaywright install chromium firefox webkit\n');
    expect(result.stdout).toContain('Chromium');
    expect(result.stdout).toContain('Firefox');
    expect(result.stdout).toContain('WebKit');

    const check = run(['--check']);
    expect(check.status, check.stderr).toBe(0);
    expect(calls()).toBe('install\nplaywright install chromium firefox webkit\n');
  });

  it('--check and --no-alias leave the shell startup file alone', () => {
    const { run, rcPath } = bootstrapFixture();
    expect(run(['--check']).stdout).toContain('alias gizmo: missing');
    expect(run(['--no-alias']).status).toBe(0);
    expect(existsSync(rcPath)).toBe(false);
  });

  it('--cross is an explicit alias for the full default browser set', () => {
    const { run, calls } = bootstrapFixture();
    const result = run(['--cross']);
    expect(result.status, result.stderr).toBe(0);
    expect(calls()).toBe('install\nplaywright install chromium firefox webkit\n');
    expect(run(['--check', '--cross']).status).toBe(0);
  });

  it('recognises an old bootstrap version as an update and refreshes the marker', () => {
    const fixture = bootstrapFixture();
    expect(fixture.run().status).toBe(0);
    const marker = JSON.parse(readFileSync(fixture.markerPath(), 'utf8')) as {
      bootstrapVersion: string;
    };
    marker.bootstrapVersion = '0.0.1';
    writeFileSync(fixture.markerPath(), `${JSON.stringify(marker, null, 2)}\n`);

    const check = fixture.run(['--check']);
    expect(check.status).toBe(2);
    expect(check.stdout).toContain('UPDATE');
    expect(check.stdout).toContain('ran before 1.0.0');
    expect(fixture.run().status).toBe(0);
    expect(
      (JSON.parse(readFileSync(fixture.markerPath(), 'utf8')) as { bootstrapVersion: string })
        .bootstrapVersion,
    ).toBe('1.0.0');
    expect(fixture.calls()).toBe('install\nplaywright install chromium firefox webkit\n');
  });

  it('repairs a missing browser without reinstalling healthy engines', () => {
    const fixture = bootstrapFixture();
    expect(fixture.run().status).toBe(0);
    const marker = JSON.parse(readFileSync(fixture.markerPath(), 'utf8')) as {
      browsers: Record<string, string[]>;
    };
    rmSync(marker.browsers.firefox![0]!, { recursive: true });

    const check = fixture.run(['--check']);
    expect(check.status).toBe(2);
    expect(check.stdout).toContain('REPAIR');
    expect(fixture.run().status).toBe(0);
    expect(fixture.calls()).toBe(
      'install\nplaywright install chromium firefox webkit\nplaywright install firefox\n',
    );
  });

  it('verifies Linux libraries and repairs them with --with-deps', () => {
    const fixture = bootstrapFixture();
    const withoutDeps = fixture.run([], { MOCK_OS: 'Linux' });
    expect(withoutDeps.status).toBe(1);
    expect(withoutDeps.stdout).toContain('Linux browser launch failed');

    const withDeps = fixture.run(['--with-deps'], { MOCK_OS: 'Linux' });
    expect(withDeps.status, withDeps.stderr).toBe(0);
    expect(fixture.calls()).toContain('playwright install-deps chromium firefox webkit');
  });
});
