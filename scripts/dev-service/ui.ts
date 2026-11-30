/** Terminal output in the same style as scripts/lib/setup.sh: `>>>` headings, ✓ ! … ✗ marks, colour only on a terminal. */

const colour = (stream: NodeJS.WriteStream) =>
  stream.isTTY === true && !process.env['NO_COLOR'] && process.env['TERM'] !== 'dumb';
const out = colour(process.stdout);
const err = colour(process.stderr);
const paint = (on: boolean, code: string) => (text: string) =>
  on ? `\u001b[${code}m${text}\u001b[0m` : text;

export const bold = paint(out, '1');
export const dim = paint(out, '2');
export const red = paint(out, '1;31');
export const green = paint(out, '1;32');
export const yellow = paint(out, '1;33');
export const blue = paint(out, '1;34');
export const magenta = paint(out, '1;35');
export const cyan = paint(out, '1;36');
export const errRed = paint(err, '1;31');
export const errDim = paint(err, '2');

export const heading = (text: string) => console.log(`\n${magenta(`>>> ${text}`)}`);
export const info = (label: string, text: string) =>
  console.log(`  ${dim(label.padEnd(14))} ${text}`);
export const ok = (text: string) => console.log(`  ${green('✓')} ${text}`);
export const warn = (text: string) => console.log(`  ${yellow('!')} ${text}`);
export const step = (text: string) => console.log(`  ${blue('…')} ${text}`);
/** Final failure line, on stderr like `die` in setup.sh. */
export const fail = (text: string) => console.error(`\n${errRed(`✗ ${text}`)}`);

let debugOn = false;
export const setDebug = (on: boolean) => {
  debugOn = on;
};
export const isDebug = () => debugOn;
/** `-debug` details go to stderr so they never mix with output other commands parse. */
export const debugLog = (text: string) => {
  if (debugOn) console.error(errDim(`[debug] ${text}`));
};

export function duration(ms: number): string {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const m = Math.floor(ms / 60_000);
  return m < 60
    ? `${m}m ${Math.floor((ms % 60_000) / 1000)}s`
    : `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** Prints log lines under a heading, dimming the timestamp so the message stands out. */
export function printLogLines(title: string, lines: string[]): void {
  if (lines.length === 0) return;
  heading(title);
  for (const line of lines) {
    const m = /^(\S+Z)\s+(\w+)\s+(.*)$/.exec(line);
    if (!m) {
      console.log(`  ${line}`);
      continue;
    }
    const [, at = '', level = '', text = ''] = m;
    const mark = level === 'ERROR' ? red('✗') : level === 'WARN' ? yellow('!') : ' ';
    const when = new Date(at);
    const time = Number.isNaN(when.getTime()) ? at : when.toLocaleTimeString([], { hour12: false });
    console.log(`  ${dim(time)} ${mark} ${text}`);
  }
}
