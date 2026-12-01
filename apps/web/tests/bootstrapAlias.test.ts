import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const repoRoot = resolve(import.meta.dirname, '../../..');
const fixtures: string[] = [];
afterEach(() => {
  for (const dir of fixtures.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Runs `ensure_alias` from the shared setup library against a throwaway zsh startup file. */
function ensureAlias(checkout: string, rc: string, shell = '/bin/zsh', expectedStatus = 0) {
  const home = join(rc, '..');
  const result = spawnSync(
    'bash',
    [
      '-c',
      `set -euo pipefail; cd "$REPO"; repo_root="$CHECKOUT"; script_cmd=./bootstrap; debug=0; force_install=0
       source scripts/lib/setup.sh; ensure_alias`,
    ],
    {
      encoding: 'utf8',
      env: {
        PATH: process.env['PATH'],
        HOME: home,
        ZDOTDIR: home,
        SHELL: shell,
        REPO: repoRoot,
        CHECKOUT: checkout,
        NO_COLOR: '1',
      },
    },
  );
  expect(result.status, result.stderr).toBe(expectedStatus);
  return result.stdout + result.stderr;
}

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'daz-gizmo-alias-test-'));
  fixtures.push(dir);
  return { dir, rc: join(dir, '.zshrc') };
}

describe('bootstrap shell aliases', () => {
  it('adds each alias, keeps existing lines, and is idempotent', () => {
    const { rc } = fixture();
    writeFileSync(rc, 'export FOO=1\n');
    expect(ensureAlias('/work/daz gizmo', rc)).toContain('added');
    expect(ensureAlias('/work/daz gizmo', rc)).toContain('all good');
    const text = readFileSync(rc, 'utf8');
    expect(text).toContain('export FOO=1\n');
    for (const alias of ['gizmo', 'studyfox', 'sf']) {
      expect(text.match(new RegExp(`alias ${alias}=`, 'g'))).toHaveLength(1);
      expect(text).toContain(`alias ${alias}=/work/daz\\ gizmo/start-gizmo.sh\n`);
    }
  });

  it('repoints the block in place when the checkout moves', () => {
    const { rc } = fixture();
    ensureAlias('/old/checkout', rc);
    const out = ensureAlias('/new/checkout', rc);
    expect(out).toContain('fixed');
    expect(out).toContain('alias gizmo=/old/checkout/start-gizmo.sh');
    const text = readFileSync(rc, 'utf8');
    for (const alias of ['gizmo', 'studyfox', 'sf']) {
      expect(text).toContain(`alias ${alias}=/new/checkout/start-gizmo.sh`);
    }
    expect(text).not.toContain('/old/checkout');
  });

  it('never replaces an alias the user wrote, and prints the line for unsupported shells', () => {
    const { rc } = fixture();
    writeFileSync(rc, "alias gizmo='echo mine'\n");
    expect(ensureAlias('/work/checkout', rc)).toContain('already defines');
    const text = readFileSync(rc, 'utf8');
    expect(text).toContain("alias gizmo='echo mine'\n");
    expect(text).toContain('alias studyfox=/work/checkout/start-gizmo.sh');
    expect(text).toContain('alias sf=/work/checkout/start-gizmo.sh');

    const unsupported = fixture();
    const out = ensureAlias('/work/checkout', unsupported.rc, '/usr/bin/fish');
    expect(out).toContain('alias gizmo=/work/checkout/start-gizmo.sh');
    expect(out).toContain('alias studyfox=/work/checkout/start-gizmo.sh');
    expect(out).toContain('alias sf=/work/checkout/start-gizmo.sh');
    expect(() => readFileSync(unsupported.rc)).toThrow();
  });

  it('preserves a user-defined new alias when upgrading the existing gizmo block', () => {
    const { rc } = fixture();
    writeFileSync(
      rc,
      "# >>> julia-studyfox alias (managed by ./bootstrap) >>>\nalias gizmo=/old/start-gizmo.sh\n# <<< julia-studyfox alias <<<\nalias sf='echo mine'\n",
    );
    const out = ensureAlias('/new', rc);
    const text = readFileSync(rc, 'utf8');
    expect(out).toContain('already defines its own sf alias');
    expect(text).toContain('alias gizmo=/new/start-gizmo.sh');
    expect(text).toContain('alias studyfox=/new/start-gizmo.sh');
    expect(text).toContain("alias sf='echo mine'");
    expect(text).not.toContain('alias sf=/new/start-gizmo.sh');
  });

  it('refuses to rewrite an unterminated managed block', () => {
    const { rc } = fixture();
    const original =
      '# >>> julia-studyfox alias (managed by ./bootstrap) >>>\nalias gizmo=/old/start-gizmo.sh\nexport KEEP=1\n';
    writeFileSync(rc, original);
    expect(ensureAlias('/new', rc, '/bin/zsh', 1)).toContain('alias block');
    expect(readFileSync(rc, 'utf8')).toBe(original);
  });
});
