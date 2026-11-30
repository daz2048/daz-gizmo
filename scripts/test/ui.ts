const useColor = (stream: NodeJS.WriteStream) =>
  stream.isTTY === true && !process.env['NO_COLOR'] && process.env['TERM'] !== 'dumb';

function painter(stream: NodeJS.WriteStream) {
  const on = useColor(stream);
  const wrap = (code: string) => (text: string) => (on ? `\u001b[${code}m${text}\u001b[0m` : text);
  return {
    bold: wrap('1'),
    dim: wrap('2'),
    red: wrap('1;31'),
    green: wrap('1;32'),
    yellow: wrap('1;33'),
    magenta: wrap('1;35'),
    cyan: wrap('1;36'),
  };
}

/** Colour is decided per stream: stderr can be a terminal while stdout is piped. */
export const out = painter(process.stdout);
export const err = painter(process.stderr);

export function say(line = ''): void {
  process.stdout.write(`${line}\n`);
}

export function warn(line: string): void {
  process.stderr.write(`${line}\n`);
}

export function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}
