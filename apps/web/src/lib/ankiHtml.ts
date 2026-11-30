import DOMPurify from 'dompurify';
import { Marked } from 'marked';
import { highlight, mathDisplay, mathInline } from './markdown.ts';

// Its own sanitiser instance, so the display sanitiser's hooks (which strip image sources) do not apply here.
const purify = DOMPurify(window);

const exporter = new Marked({ gfm: true, breaks: true });
exporter.use({
  extensions: [
    highlight,
    // Anki renders MathJax delimiters, so math stays as source instead of KaTeX markup.
    { ...mathDisplay, renderer: (token) => `\\[${token.text ?? ''}\\]` },
    { ...mathInline, renderer: (token) => `\\(${token.text ?? ''}\\)` },
  ],
  renderer: {
    image({ href, text }) {
      const m = /^media:([a-f0-9]{64})$/.exec(href);
      return m ? `<img data-media-id="${m[1]}" alt="${text.replace(/["<>&]/g, '')}">` : false;
    },
  },
});

/**
 * Card Markdown to the HTML Anki stores in a field. Sanitised, and only stored images survive: each becomes
 * `<img src="<name>">` using `imageName`; remote images and images without a file are dropped.
 */
export function markdownToAnkiHtml(
  md: string,
  imageName: (mediaId: string) => string | undefined,
): string {
  const raw = exporter.parse(md, { async: false });
  const clean = purify.sanitize(raw, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      'style',
      'form',
      'input',
      'button',
      'textarea',
      'select',
      'audio',
      'video',
      'source',
      'track',
      'picture',
      'image',
    ],
  });
  const withImages = clean
    .replace(/<img\b(?![^>]*\bdata-media-id=)[^>]*>/g, '')
    .replace(/<img\b[^>]*\bdata-media-id="([a-f0-9]{64})"[^>]*>/g, (tag, id: string) => {
      const name = imageName(id);
      const alt = /\balt="([^"]*)"/.exec(tag)?.[1];
      return name ? `<img src="${name}"${alt ? ` alt="${alt}"` : ''}>` : '';
    })
    .trim();
  const single = /^<p>([\s\S]*)<\/p>$/.exec(withImages);
  return single && !single[1]?.includes('<p>') ? (single[1] ?? '').trim() : withImages;
}
