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
// A port per fixture, well away from a real dev server on 5173.
let nextPort = 41000 + Math.floor(Math.random() * 2000) * 10;

function runStart(
  args: string[] = [],
  extraEnv: Record<string, string> = {},
  attached = true,
  input = '',
) {
  const dir = mkdtempSync(join(tmpdir(), 'julia-studyfox-start-test-'));
  fixtures.push(dir);
  const port = (nextPort += 10);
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
  [[ " \${MOCK_BUSY_PORTS:-} " == *" $3 "* ]] && exit 1
  exit 0
fi
exec "$REAL_NODE" "$@"`,
  );
  executable(
    'npm',
    `if [[ "\${1:-}" == "--version" ]]; then echo "test"; exit 0; fi
if [[ "\${1:-}" == "install" ]]; then mkdir -p node_modules; exit 0; fi
printf '%s\\n' "$@" > "$MOCK_NPM_ARGS"
printf '%s' "\${BROWSER:-}" > "$MOCK_BROWSER"
port=5173
while [[ $# -gt 0 ]]; do [[ "$1" == --port ]] && port="$2"; shift; done
if [[ "\${MOCK_SERVE:-0}" == 1 ]]; then
  echo "  Local:   http://localhost:$port/"
  exec "$REAL_NODE" -e 'require("node:http").createServer((q, s) => s.end(process.env.MOCK_PAGE ?? "<meta data-julia-studyfox-app><title>Julia Studyfox</title>")).listen(Number(process.argv[1]), "localhost")' "$port"
fi`,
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
    DAZ_APP_PORT: String(port),
    // Keeps the gizmo alias step away from the developer's real shell startup file.
    SHELL: '/bin/zsh',
    ZDOTDIR: dir,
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
  const again = (moreArgs: string[] = [], moreEnv: Record<string, string> = {}) =>
    spawnSync('bash', [join(dir, 'start-gizmo.sh'), ...moreArgs], {
      cwd: dir,
      env: { ...env, ...moreEnv },
      encoding: 'utf8',
    });
  return { dir, result, port, again };
}

afterEach(() => {
  for (const dir of fixtures.splice(0)) {
    // A background test may have left a service behind; stop it before deleting its directory.
    spawnSync('bash', [join(dir, 'start-gizmo.sh'), 'stop'], { cwd: dir, env: process.env });
    rmSync(dir, { recursive: true, force: true });
  }
});

const npmArgs = (dir: string) => readFileSync(join(dir, 'npm-args'), 'utf8');
const viteArgs = (...args: string[]) =>
  `run\ndev\n-w\n@julia-studyfox/web\n--\n${args.join('\n')}\n`;

describe('startup browser opening', { timeout: 30_000 }, () => {
  it('starts Vite in the foreground with automatic opening in the macOS default browser', () => {
    const { dir, result, port } = runStart();
    expect(result.status, result.stderr).toBe(0);
    expect(npmArgs(dir)).toBe(viteArgs('--port', String(port), '--open'));
    expect(readFileSync(join(dir, 'browser'), 'utf8')).toBe('open');
  });

  it('forwards --no-open without adding --open', () => {
    const { dir, result, port } = runStart(['--', '--no-open']);
    expect(result.status, result.stderr).toBe(0);
    expect(npmArgs(dir)).toBe(viteArgs('--port', String(port), '--no-open'));
  });

  it('keeps an explicit port and open path', () => {
    const { dir, result } = runStart(['--', '--open', '/study', '--port', '5180']);
    expect(result.status, result.stderr).toBe(0);
    expect(npmArgs(dir)).toBe(viteArgs('--open=/study', '--port', '5180'));
  });

  it('falls back to the next free port, names the data caveat and never opens the busy one', () => {
    const port = nextPort + 10;
    const { dir, result } = runStart([], { MOCK_BUSY_PORTS: `${port} ${port + 1}` });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(`port ${port} is busy`);
    expect(result.stdout).toContain(`using port ${port + 2} instead of ${port}`);
    expect(result.stdout).toContain('starts empty');
    expect(npmArgs(dir)).toBe(viteArgs('--port', String(port + 2), '--open'));
    expect(() => readFileSync(join(dir, 'open-args'))).toThrow();
  });

  it('stops when no port in the range is free', () => {
    const busy = Array.from({ length: 10 }, (_, i) => i);
    const { dir, result, port } = runStart([], {
      MOCK_BUSY_PORTS: busy.map((i) => nextPort + 10 + i).join(' '),
    });
    expect(port).toBe(nextPort);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('are all busy');
    expect(() => readFileSync(join(dir, 'npm-args'))).toThrow();
  });

  it('treats `start` as the default command and refuses other bare words', () => {
    const { dir, result, port, again } = runStart(['start']);
    expect(result.status, result.stderr).toBe(0);
    expect(npmArgs(dir)).toBe(viteArgs('--port', String(port), '--open'));
    const stray = again(['strat']);
    expect(stray.status).toBe(1);
    expect(stray.stderr).toContain('unknown command: strat');
    const debug = again(['debug', 'status']);
    expect(debug.status).toBe(3);
    expect(debug.stderr).toContain('>>> Debug report (exit 3');
    expect(debug.stderr).toContain('Service state  none');
  });

  it('keeps compact and full help side-effect free', () => {
    const { dir, result, again } = runStart(['-h']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('--no-open');
    expect(result.stdout).toContain('stop && ./start-gizmo.sh');
    const full = again(['-h', '--full']);
    expect(full.status).toBe(0);
    expect(full.stdout).toContain('lsof -nP -iTCP:');
    expect(full.stdout).toContain('kill <PID>');
    expect(full.stdout).toContain('kill -9 <PID>');
    expect(full.stdout).toContain('command -v studyfox');
    expect(() => readFileSync(join(dir, 'npm-args'))).toThrow();
    expect(() => readFileSync(join(dir, 'open-args'))).toThrow();
    expect(existsSync(join(dir, '.zshrc'))).toBe(false);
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

  it('accepts bootstrap on Enter but not on end of input', () => {
    const accepted = runStart([], { DAZ_BOOTSTRAP_PROMPT: 'always' }, true, '\n');
    expect(accepted.result.status, accepted.result.stderr).toBe(0);
    expect(accepted.result.stderr).toContain('[Y/n] (Enter = Yes)');
    expect(readFileSync(join(accepted.dir, 'bootstrap-args'), 'utf8')).toBe('\n');

    const closed = runStart([], { DAZ_BOOTSTRAP_PROMPT: 'always' });
    expect(closed.result.status, closed.result.stderr).toBe(0);
    expect(existsSync(join(closed.dir, 'bootstrap-args'))).toBe(false);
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
    expect(existsSync(join(dir, '.zshrc'))).toBe(false);
  });
});

describe('shell alias section', { timeout: 30_000 }, () => {
  it('adds the alias, then reports all good, and fixes one that points elsewhere', () => {
    const { dir, result, again } = runStart();
    const rc = join(dir, '.zshrc');
    expect(result.stdout).toContain('>>> Shell alias');
    expect(result.stdout).toContain('added: gizmo runs');
    expect(readFileSync(rc, 'utf8')).toContain(`alias gizmo=${dir}/start-gizmo.sh`);

    expect(again(['--foreground']).stdout).toContain('all good: gizmo runs');

    writeFileSync(rc, readFileSync(rc, 'utf8').replace(dir, '/old/checkout'));
    const fixed = again(['--foreground']).stdout;
    expect(fixed).toContain('fixed: gizmo now runs');
    expect(fixed).toContain('/old/checkout');
    expect(readFileSync(rc, 'utf8')).toContain(`alias gizmo=${dir}/start-gizmo.sh`);
  });

  it('--no-alias leaves the shell startup file alone', () => {
    const { dir, result } = runStart(['--no-alias']);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('--no-alias');
    expect(existsSync(join(dir, '.zshrc'))).toBe(false);
  });
});

describe('background service', { timeout: 60_000 }, () => {
  it('runs in the background, checks the app answers, then opens it', () => {
    const { dir, result, port, again } = runStart([], { MOCK_SERVE: '1' }, false);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(`app is working at http://localhost:${port}`);
    expect(result.stdout).toContain('closing this terminal will not stop it');
    expect(readFileSync(join(dir, 'open-args'), 'utf8')).toBe(`open\nhttp://localhost:${port}\n`);
    // Vite never opens a browser itself in the background; the script does after the check.
    expect(npmArgs(dir)).toBe(viteArgs('--port', String(port)));

    const status = again(['status']);
    expect(status.status).toBe(0);
    expect(status.stdout).toContain('>>> Service');
    expect(status.stdout).toMatch(/Service\s+pid \d+, up/);
    expect(status.stdout).toContain(`http://localhost:${port} serves the app`);
    expect(readFileSync(join(dir, 'data/.run/service/service.log'), 'utf8')).toContain(
      'dev server ready',
    );

    const second = again([]);
    expect(second.status, second.stderr).toBe(0);
    expect(second.stdout).toContain('>>> Service');
    expect(second.stdout).toMatch(/Service\s+pid \d+, up/);
    expect(second.stdout).toMatch(/Dev server\s+running, pid \d+/);
    expect(second.stdout).toContain(`http://localhost:${port} serves the app`);
    expect(second.stdout).toContain('./start-gizmo.sh stop');
    expect(second.stdout).not.toContain('>>> Running service');

    const stopped = again(['stop']).stdout;
    expect(stopped).toContain('>>> Stopping the service');
    expect(stopped).toMatch(/service pid \d+ stopped in/);
    expect(stopped).toMatch(/dev server pid \d+ is gone/);
    expect(stopped).toContain(`http://localhost:${port} is free`);
    expect(again(['status']).status).toBe(3);
  });

  it('replaces a running service from an older start version', () => {
    const { dir, result, port, again } = runStart(['--', '--no-open'], { MOCK_SERVE: '1' }, false);
    expect(result.status, result.stderr).toBe(0);
    const script = join(dir, 'start-gizmo.sh');
    writeFileSync(
      script,
      readFileSync(script, 'utf8').replace(/START_VERSION="[^"]+"/, 'START_VERSION="9.9.9"'),
    );

    const second = again(['--', '--no-open']);
    expect(second.status, second.stderr).toBe(0);
    expect(second.stdout).toContain('a service is running but the app is not working');
    expect(second.stdout).toContain('this checkout has 9.9.9');
    expect(second.stdout).toContain(`app is working at http://localhost:${port}`);
  });

  it('does not open a browser on an address that is not the app, and explains instead of trying ports', () => {
    const { dir, result, port } = runStart(
      [],
      { MOCK_SERVE: '1', MOCK_PAGE: 'something else', DAZ_HEALTH_WAIT: '1' },
      false,
    );
    expect(result.status).toBe(1);
    expect(result.stdout).toContain(
      `port ${port}: http://localhost:${port} answers, but does not identify`,
    );
    expect(result.stdout).not.toContain(`port ${port + 1}:`);
    expect(result.stdout).toContain('>>> Why it did not start');
    expect(result.stdout).toContain('The reported port answers, but not with this checkout');
    expect(result.stdout).toContain('>>> Log lines from the last start');
    expect(result.stdout).toContain('>>> Fresh start');
    expect(result.stdout).toContain('./start-gizmo.sh stop && ./start-gizmo.sh');
    expect(result.stdout).toContain(`lsof -nP -iTCP:${port} -sTCP:LISTEN`);
    expect(result.stdout).toContain('kill <PID>');
    expect(result.stderr).toContain('auto-recovery cannot fix this one');
    expect(() => readFileSync(join(dir, 'open-args'))).toThrow();
    expect(existsSync(join(dir, 'data/.run/service/service.json'))).toBe(false);
  });
});

function bootstrapFixture(linuxLibrariesAvailable = process.platform === 'linux') {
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
  if [[ "\${MOCK_LINUX_LIBRARIES_READY:-0}" == 1 || -f "$MOCK_LINUX_LIBS" ]]; then exit 0; fi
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
    MOCK_OS: process.platform === 'linux' ? 'Linux' : 'Darwin',
    MOCK_LINUX_LIBRARIES_READY: linuxLibrariesAvailable ? '1' : '0',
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

describe('bootstrap', { timeout: 20_000 }, () => {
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
    const check = run(['--check']).stdout;
    for (const name of ['gizmo', 'studyfox', 'sf']) {
      expect(check).toContain(`alias ${name}: missing`);
    }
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
    const fixture = bootstrapFixture(false);
    const withoutDeps = fixture.run([], { MOCK_OS: 'Linux' });
    expect(withoutDeps.status).toBe(1);
    expect(withoutDeps.stdout).toContain('Linux browser launch failed');

    const withDeps = fixture.run(['--with-deps'], { MOCK_OS: 'Linux' });
    expect(withDeps.status, withDeps.stderr).toBe(0);
    expect(fixture.calls()).toContain('playwright install-deps chromium firefox webkit');
  });
});
