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
function ensureAlias(checkout: string, rc: string, shell = '/bin/zsh') {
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
  expect(result.status, result.stderr).toBe(0);
  return result.stdout;
}

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'daz-gizmo-alias-test-'));
  fixtures.push(dir);
  return { dir, rc: join(dir, '.zshrc') };
}

describe('bootstrap gizmo alias', () => {
  it('adds one managed block, keeps existing lines, and is idempotent', () => {
    const { rc } = fixture();
    writeFileSync(rc, 'export FOO=1\n');
    expect(ensureAlias('/work/daz gizmo', rc)).toContain('added');
    expect(ensureAlias('/work/daz gizmo', rc)).toContain('all good');
    const text = readFileSync(rc, 'utf8');
    expect(text).toContain('export FOO=1\n');
    expect(text.match(/alias gizmo=/g)).toHaveLength(1);
    expect(text).toContain('alias gizmo=/work/daz\\ gizmo/start-gizmo.sh\n');
  });

  it('repoints the block in place when the checkout moves', () => {
    const { rc } = fixture();
    ensureAlias('/old/checkout', rc);
    const out = ensureAlias('/new/checkout', rc);
    expect(out).toContain('fixed');
    expect(out).toContain('alias gizmo=/old/checkout/start-gizmo.sh');
    const text = readFileSync(rc, 'utf8');
    expect(text).toContain('alias gizmo=/new/checkout/start-gizmo.sh');
    expect(text).not.toContain('/old/checkout');
  });

  it('never replaces an alias the user wrote, and prints the line for unsupported shells', () => {
    const { rc } = fixture();
    writeFileSync(rc, "alias gizmo='echo mine'\n");
    expect(ensureAlias('/work/checkout', rc)).toContain('already defines');
    expect(readFileSync(rc, 'utf8')).toBe("alias gizmo='echo mine'\n");

    const unsupported = fixture();
    const out = ensureAlias('/work/checkout', unsupported.rc, '/usr/bin/fish');
    expect(out).toContain('alias gizmo=/work/checkout/start-gizmo.sh');
    expect(() => readFileSync(unsupported.rc)).toThrow();
  });
});
