import DOMPurify from 'dompurify';
import katex from 'katex';
import { Marked, type TokenizerAndRendererExtension } from 'marked';

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function renderMath(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      output: 'htmlAndMathml',
      trust: false,
      strict: 'ignore',
    });
  } catch {
    return `<code>${escapeHtml(tex)}</code>`;
  }
}

/** `==text==`, using the same rule as core's parser: no whitespace just inside the markers. */
export const highlight: TokenizerAndRendererExtension = {
  name: 'highlight',
  level: 'inline',
  start: (src) => src.indexOf('=='),
  tokenizer(src) {
    const m = /^==(?=\S)(.+?)(?<=\S)==/.exec(src);
    if (!m) return undefined;
    return {
      type: 'highlight',
      raw: m[0],
      text: m[1] ?? '',
      tokens: this.lexer.inlineTokens(m[1] ?? ''),
    };
  },
  renderer(token) {
    return `<mark class="hl">${this.parser.parseInline(token.tokens ?? [])}</mark>`;
  },
};

export const mathDisplay: TokenizerAndRendererExtension = {
  name: 'mathDisplay',
  level: 'inline',
  start: (src) => src.indexOf('$$'),
  tokenizer(src) {
    const m = /^\$\$([\s\S]+?)\$\$/.exec(src);
    return m ? { type: 'mathDisplay', raw: m[0], text: (m[1] ?? '').trim() } : undefined;
  },
  renderer: (token) => renderMath(token.text ?? '', true),
};

// Pandoc's rule keeps prices like "$5 and $6" out of math: no space inside the dollars, no digit after.
export const mathInline: TokenizerAndRendererExtension = {
  name: 'mathInline',
  level: 'inline',
  start: (src) => src.indexOf('$'),
  tokenizer(src) {
    const m = /^\$(?!\s)((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/.exec(src);
    return m ? { type: 'mathInline', raw: m[0], text: m[1] ?? '' } : undefined;
  },
  renderer: (token) => renderMath(token.text ?? '', false),
};

const marked = new Marked({ gfm: true, breaks: true });
marked.use({
  extensions: [highlight, mathDisplay, mathInline],
  renderer: {
    // Stored images are resolved to object URLs by the component after sanitising.
    image({ href, text }) {
      const m = /^media:([a-f0-9]{64})$/.exec(href);
      return m ? `<img data-media-id="${m[1]}" alt="${escapeHtml(text)}" class="md-media">` : false;
    },
  },
});

// KaTeX positions glyphs with inline styles; only plain lengths and colours survive, so a
// style attribute can never reposition content over the app (no `position`, `url(...)`, etc.).
const SAFE_STYLE =
  /^(?:\s*[a-z-]+\s*:\s*(?:-?[\d.]+(?:em|px|%|ex)?|#[0-9a-f]{3,8}|[a-z]+)\s*(?:;|$))+$/i;
const BANNED_STYLE_PROPS = /(?:^|;)\s*(?:position|behavior|-moz-binding)\s*:/i;

let hooked = false;
function ensureHooks(): void {
  if (hooked) return;
  hooked = true;
  DOMPurify.addHook('uponSanitizeAttribute', (_node, data) => {
    if (
      data.attrName === 'style' &&
      (!SAFE_STYLE.test(data.attrValue) || BANNED_STYLE_PROPS.test(data.attrValue))
    ) {
      data.keepAttr = false;
    }
  });
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.nodeName === 'A') {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
    blockRemoteResources(node);
  });
}

/**
 * The app makes no network requests, so the only images that render are `media:` ones: they carry no
 * `src` here and the component points them at a stored blob. Any other source is removed, leaving a
 * placeholder with the alt text, so opening a card can never contact a third-party server.
 */
function blockRemoteResources(node: Element): void {
  node.removeAttribute('srcset');
  node.removeAttribute('poster');
  node.removeAttribute('background');
  if (node.nodeName !== 'IMG' || !node.hasAttribute('src')) return;
  node.removeAttribute('src');
  if (node.hasAttribute('data-media-id')) return;
  const alt = node.getAttribute('alt')?.trim();
  node.setAttribute('alt', alt ? `Remote image not shown: ${alt}` : 'Remote image not shown');
  node.setAttribute('class', `${node.getAttribute('class') ?? ''} md-blocked`.trim());
}

export function sanitizeHtml(html: string): string {
  ensureHooks();
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true, svg: true, mathMl: true },
    ADD_TAGS: ['semantics', 'annotation'],
    ADD_ATTR: ['encoding'],
    FORBID_TAGS: [
      'style',
      'form',
      'input',
      'button',
      'textarea',
      'select',
      // Media and SVG elements that fetch a URL; cards only ever need stored images.
      'audio',
      'video',
      'source',
      'track',
      'picture',
      'image',
      'use',
      'feimage',
      'mglyph',
    ],
  });
}

const CACHE_LIMIT = 500;
const cache = new Map<string, string>();

/**
 * Card Markdown to safe HTML: GFM, `==highlights==` as `<mark>`, KaTeX math, and `media:<sha>`
 * images as placeholders. The result is sanitised as a whole because card text comes from a
 * scraped third-party source.
 */
export function renderMarkdown(md: string): string {
  const hit = cache.get(md);
  if (hit !== undefined) {
    cache.delete(md);
    cache.set(md, hit);
    return hit;
  }
  let html: string;
  try {
    html = sanitizeHtml(marked.parse(md, { async: false }));
  } catch {
    html = `<pre>${escapeHtml(md)}</pre>`;
  }
  cache.set(md, html);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  return html;
}
