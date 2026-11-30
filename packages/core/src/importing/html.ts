export interface HtmlToMarkdownOptions {
  /** Maps an `<img src>` to a media id; `undefined` means the image is not available and is dropped. */
  image?: (src: string) => string | undefined;
}

export interface HtmlToMarkdownResult {
  md: string;
  /** Images kept as `media:` references. */
  images: number;
  /** Images dropped because no file backs them (remote, data URLs, missing files). */
  missingImages: number;
  /** `[sound:…]` clips dropped. */
  sounds: number;
  /** Tables flattened to lines of text. */
  tables: number;
}

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  copy: '©',
  times: '×',
  divide: '÷',
  deg: '°',
  euro: '€',
  pound: '£',
  middot: '·',
  laquo: '«',
  raquo: '»',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body.startsWith('#')) {
      const code =
        body[1]?.toLowerCase() === 'x' ? parseInt(body.slice(2), 16) : Number(body.slice(1));
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    return NAMED[body.toLowerCase()] ?? whole;
  });
}

/** Rewrites Anki's MathJax delimiters to the app's `$…$` and `$$…$$`, escaping Markdown in the rest. */
function textToMarkdown(text: string, raw: boolean): string {
  if (raw) return text;
  return text
    .split(/(\\\(.+?\\\)|\\\[[\s\S]+?\\\])/g)
    .map((part) => {
      const inline = /^\\\((.+)\\\)$/s.exec(part);
      if (inline) return `$${(inline[1] ?? '').trim()}$`;
      const display = /^\\\[([\s\S]+)\\\]$/.exec(part);
      if (display) return `$$${(display[1] ?? '').trim()}$$`;
      return part
        .replace(/[\\*`<]/g, '\\$&')
        .replace(/(^|[^\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, (m) => m.replace('_', '\\_'));
    })
    .join('');
}

interface Frame {
  tag: string;
  buf: string;
  attrs: string;
  counter: number;
  cells: string[];
}

const frame = (tag: string, attrs = ''): Frame => ({ tag, buf: '', attrs, counter: 0, cells: [] });

const attr = (attrs: string, name: string): string | undefined => {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(attrs);
  const value = m?.[1] ?? m?.[2] ?? m?.[3];
  return value === undefined ? undefined : decodeEntities(value);
};

const INLINE_MARK: Record<string, string> = {
  b: '**',
  strong: '**',
  i: '*',
  em: '*',
  s: '~~',
  strike: '~~',
  del: '~~',
  code: '`',
  tt: '`',
  kbd: '`',
  mark: '==',
};

const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'wbr']);

const INLINE_TAGS = new Set(['a', 'span', 'font', 'u', 'sub', 'sup', ...Object.keys(INLINE_MARK)]);

/** Whether text added to this frame starts a line, so its leading space is only HTML whitespace. */
const atLineStart = (f: Frame): boolean =>
  f.buf.endsWith('\n') || (f.buf === '' && !INLINE_TAGS.has(f.tag));

/** Appends `text` to `buf` after at least `n` newlines (none when `buf` is empty). */
function withBreak(buf: string, n: number): string {
  if (buf === '') return buf;
  const trimmed = buf.replace(/[ \t]+$/, '');
  const have = /\n*$/.exec(trimmed)?.[0].length ?? 0;
  return trimmed + '\n'.repeat(Math.max(0, n - have));
}

/**
 * Converts the HTML Anki stores in fields to the Markdown flavour Rich text uses. The result never
 * contains HTML: unknown tags are dropped (their text stays), scripts and styles are removed, and
 * Markdown characters in the text are escaped. Rendering still sanitises, as with all imported content.
 */
export function htmlToMarkdown(
  html: string,
  options: HtmlToMarkdownOptions = {},
): HtmlToMarkdownResult {
  const result: HtmlToMarkdownResult = {
    md: '',
    images: 0,
    missingImages: 0,
    sounds: 0,
    tables: 0,
  };
  const source = html
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/\[sound:[^\]]*\]/g, () => {
      result.sounds++;
      return '';
    });

  const stack: Frame[] = [frame('root')];
  const top = () => stack[stack.length - 1] as Frame;
  const inside = (...tags: string[]) => stack.some((f) => tags.includes(f.tag));
  const append = (s: string) => {
    top().buf += s;
  };
  const block = (n: number) => {
    top().buf = withBreak(top().buf, n);
  };

  const close = (f: Frame) => {
    const parent = top();
    const mark = INLINE_MARK[f.tag];
    if (mark) {
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(f.buf);
      const [, lead = '', core = '', trail = ''] = m ?? [];
      parent.buf += core === '' ? lead + trail : `${lead}${mark}${core}${mark}${trail}`;
      return;
    }
    switch (f.tag) {
      case 'p':
      case 'ul':
      case 'ol':
      case 'table':
      case 'h1':
      case 'h2':
      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6': {
        const level = /^h(\d)$/.exec(f.tag)?.[1];
        const body = f.buf.trim();
        if (body === '') return;
        const heading = level ? `${'#'.repeat(Number(level))} ` : '';
        // A list nested in a list item continues that item instead of starting a new block.
        const gap = parent.tag === 'li' ? 1 : 2;
        parent.buf = withBreak(parent.buf, gap) + heading + body + '\n'.repeat(gap);
        return;
      }
      case 'div': {
        const body = f.buf.trim();
        if (body === '') return;
        parent.buf = withBreak(parent.buf, 1) + body + '\n';
        return;
      }
      case 'blockquote': {
        const body = f.buf.trim();
        if (body === '') return;
        const quoted = body.replace(/^/gm, '> ');
        parent.buf = withBreak(parent.buf, 2) + quoted + '\n\n';
        return;
      }
      case 'pre': {
        parent.buf =
          withBreak(parent.buf, 2) + '```\n' + f.buf.replace(/^\n+|\n+$/g, '') + '\n```\n\n';
        return;
      }
      case 'li': {
        const body = f.buf.trim().replace(/\n/g, '\n  ');
        if (body === '') return;
        const ordered = parent.tag === 'ol';
        parent.counter++;
        parent.buf += `${ordered ? `${parent.counter}. ` : '- '}${body}\n`;
        return;
      }
      case 'td':
      case 'th':
        parent.cells.push(f.buf.trim().replace(/\s*\n\s*/g, ' '));
        return;
      case 'tr': {
        const row = f.cells.filter((c) => c !== '').join(' | ');
        if (row !== '') parent.buf = withBreak(parent.buf, 1) + row + '\n';
        return;
      }
      case 'a': {
        const href = attr(f.attrs, 'href');
        const text = f.buf.trim();
        parent.buf +=
          href && /^https?:\/\//i.test(href) && text !== ''
            ? `[${text.replace(/\]/g, '\\]')}](${href.replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\s/g, '%20')})`
            : f.buf;
        return;
      }
      default:
        parent.buf += f.buf;
    }
  };

  const TOKEN =
    /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|[^<]+|</g;
  for (const match of source.matchAll(TOKEN)) {
    const [whole, slash, rawTag, attrs = ''] = match;
    if (rawTag === undefined) {
      if (whole.startsWith('<!--')) continue;
      const pre = inside('pre', 'code');
      let text = decodeEntities(pre ? whole : whole.replace(/[ \t\r\n\f]+/g, ' '));
      if (!pre && atLineStart(top())) text = text.replace(/^ +/, '');
      append(textToMarkdown(text, pre));
      continue;
    }
    const tag = rawTag.toLowerCase();
    if (slash) {
      const index = stack.map((f) => f.tag).lastIndexOf(tag);
      if (index <= 0) continue;
      while (stack.length > index + 1) close(stack.pop() as Frame);
      close(stack.pop() as Frame);
      continue;
    }
    if (tag === 'br') {
      append('\n');
    } else if (tag === 'hr') {
      block(2);
      append('---\n\n');
    } else if (tag === 'img') {
      const src = attr(attrs, 'src') ?? '';
      const id = options.image?.(src);
      if (id) {
        const alt = (attr(attrs, 'alt') ?? '').replace(/[\][\r\n]+/g, ' ').trim();
        append(`![${alt}](media:${id})`);
        result.images++;
      } else {
        result.missingImages++;
      }
    } else if (!VOID.has(tag)) {
      if (tag === 'table') result.tables++;
      stack.push(frame(tag, attrs));
    }
  }
  while (stack.length > 1) close(stack.pop() as Frame);

  result.md = top()
    .buf.replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return result;
}

/** True when the text holds something that looks like an HTML tag or entity. */
export const looksLikeHtml = (text: string): boolean =>
  /<\/?[a-z][a-z0-9]*\b[^>]*>|&[a-z]+;|&#\d+;/i.test(text);
