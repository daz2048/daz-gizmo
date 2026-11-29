import { describe, expect, it } from 'vitest';
import { buildProgram, helpFor, splitDebugFlag } from '../src/cli.ts';
import { DebugLog } from '../src/debug.ts';
import { renderHelp } from '../src/help.ts';

const program = () => buildProgram(() => ({ paths: {} as never, debug: new DebugLog(false) }));

describe('cli help', () => {
  it('renders compact help for the program and every command without side effects', () => {
    const p = program();
    const main = renderHelp(p, undefined, { full: false, color: false });
    expect(main).toContain('QUICK START');
    expect(main).toContain('-h --full');
    expect(main).not.toContain('\u001b[');
    for (const command of p.commands) {
      const text = renderHelp(p, command.name(), { full: false, color: false });
      expect(text).toContain(`Usage: gizmo-export ${command.name()}`);
      expect(text).toContain('QUICK START');
      expect(text).toContain('OPTIONS');
      expect(text.split('\n').length).toBeLessThan(40);
    }
  });

  it('adds details, privacy and exit status with --full, and colours only when asked', () => {
    const p = program();
    const full = renderHelp(p, 'extract', { full: true, color: false });
    expect(full).toContain('PRIVACY');
    expect(full).toContain('EXIT STATUS');
    expect(full).not.toContain('-h --full');
    expect(renderHelp(p, 'login', { full: false, color: true })).toContain('\u001b[');
  });

  it('documents observe-only runs and the opt-in --strict-guard on recon, extract and the main page', () => {
    const p = program();
    for (const name of ['recon', 'extract']) {
      const compact = renderHelp(p, name, { full: false, color: false });
      expect(compact).toContain('--strict-guard');
      expect(compact).toMatch(/default: observe only/);
      const full = renderHelp(p, name, { full: true, color: false });
      expect(full).toMatch(/non-GET requests/);
      expect(full).toContain('--strict-guard');
    }
    const main = renderHelp(p, undefined, { full: true, color: false });
    expect(main).toContain('only OBSERVE the app');
    expect(main).toContain('always GET-only');
    expect(main).not.toContain('Read-only: only GET/HEAD are ever allowed');
  });

  it('shows help for -h/--help or an empty command line, otherwise leaves parsing to commander', () => {
    const p = program();
    expect(helpFor(p, [], false)).toContain('COMMANDS');
    expect(helpFor(p, ['media', '-h'], false)).toContain('Usage: gizmo-export media');
    expect(helpFor(p, ['verify', '--help', '--full'], false)).toContain('EXIT STATUS');
    expect(helpFor(p, ['verify', '--bundle', 'latest'], false)).toBeUndefined();
  });

  it('accepts -debug as well as --debug', () => {
    expect(splitDebugFlag(['verify', '-debug', '--strict'])).toEqual({
      debug: true,
      args: ['verify', '--strict'],
    });
    expect(splitDebugFlag(['verify']).debug).toBe(false);
  });
});

describe('DebugLog', () => {
  it('writes only when enabled, scrubs URL secrets and keeps a tail', () => {
    const lines: string[] = [];
    const off = new DebugLog(false, (l) => lines.push(l));
    off.log('quiet');
    expect(lines).toEqual([]);
    expect(off.tail()).toHaveLength(1);

    const on = new DebugLog(true, (l) => lines.push(l));
    on.log('GET https://x.example.test/a?token=SECRET');
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain('SECRET');
    for (let i = 0; i < 100; i++) on.log(`line ${i}`);
    expect(on.tail()).toHaveLength(30);
  });
});
