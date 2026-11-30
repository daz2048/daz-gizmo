import DOMPurify from 'dompurify';

/** Anything that would fetch a URL: only same-document `#id` references are kept. */
const EXTERNAL_URL = /url\(\s*['"]?\s*(?!#)|@import/i;

function makePurifier() {
  const purifier = DOMPurify(window);
  purifier.addHook('uponSanitizeElement', (node, data) => {
    if (data.tagName === 'style' && EXTERNAL_URL.test(node.textContent ?? '')) {
      node.textContent = '';
    }
  });
  purifier.addHook('uponSanitizeAttribute', (_node, data) => {
    const name = data.attrName.toLowerCase();
    const value = data.attrValue.trim();
    if ((name === 'href' || name === 'xlink:href') && !value.startsWith('#')) data.keepAttr = false;
    if (EXTERNAL_URL.test(value)) data.keepAttr = false;
  });
  return purifier;
}

let purifier: ReturnType<typeof makePurifier> | undefined;

/**
 * Returns a safe, standalone SVG document, or null if the text is not an SVG. Mascots render through
 * `<img>`, which never runs scripts, so this is defence in depth for a file opened on its own.
 */
export function sanitiseSvg(text: string): string | null {
  const parsed = new DOMParser().parseFromString(text, 'image/svg+xml');
  if (parsed.querySelector('parsererror') || parsed.documentElement.localName !== 'svg')
    return null;

  purifier ??= makePurifier();
  const fragment = purifier.sanitize(new XMLSerializer().serializeToString(parsed), {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_TAGS: ['style'],
    FORBID_TAGS: ['script', 'foreignObject', 'image', 'a', 'iframe', 'embed', 'object'],
    RETURN_DOM_FRAGMENT: true,
  });
  const svg = fragment.firstElementChild;
  if (svg?.localName !== 'svg') return null;
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return new XMLSerializer().serializeToString(svg);
}
