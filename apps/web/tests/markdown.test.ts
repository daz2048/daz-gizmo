import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../src/lib/markdown.ts';

function dom(md: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = renderMarkdown(md);
  return root;
}

describe('renderMarkdown sanitising', () => {
  it('neutralises <img onerror> and <script> from scraped content', () => {
    const root = dom('Hello <img src=x onerror="alert(1)"> world\n\n<script>alert(2)</script>');
    expect(root.querySelector('script')).toBeNull();
    expect(root.querySelector('img')?.hasAttribute('onerror')).toBe(false);
    expect(root.innerHTML).not.toMatch(/onerror|alert\(/i);
  });

  it('removes iframes, event handlers, javascript: links, <style> and fixed positioning', () => {
    const html = renderMarkdown(
      [
        '<iframe src="https://evil.example"></iframe>',
        '<a href="javascript:alert(1)" onclick="alert(2)">x</a>',
        '<style>body{display:none}</style>',
        '<div style="position:fixed;top:0;left:0;width:100%;height:100%" onmouseover="alert(3)">cover</div>',
        '<svg onload="alert(4)"><script>alert(5)</script></svg>',
        '<math><mi xlink:href="javascript:alert(6)">x</mi></math>',
        '[md link](javascript:alert(7))',
      ].join('\n\n'),
    );
    expect(html).not.toMatch(
      /<iframe|<style|<script|onclick|onmouseover|onload|javascript:|position/i,
    );
  });

  it('opens links safely', () => {
    const a = dom('[docs](https://example.com)').querySelector('a');
    expect(a?.getAttribute('href')).toBe('https://example.com');
    expect(a?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(a?.getAttribute('target')).toBe('_blank');
  });
});

describe('renderMarkdown features', () => {
  it('renders ==highlights== as <mark>, including inside other markup', () => {
    const root = dom('The ==mitochondria== is **the ==powerhouse==**');
    expect([...root.querySelectorAll('mark.hl')].map((m) => m.textContent)).toEqual([
      'mitochondria',
      'powerhouse',
    ]);
  });

  it('does not treat spaced == as a highlight', () => {
    expect(dom('a == b == c').querySelector('mark')).toBeNull();
  });

  it('renders KaTeX for inline and display math and keeps its styling', () => {
    const root = dom('Inline $x^2 + \\sqrt{y}$ and\n\n$$\\frac{a}{b}$$');
    expect(root.querySelectorAll('.katex').length).toBe(2);
    expect(root.querySelector('.katex-display')).not.toBeNull();
    expect(root.querySelector('.katex-mathml math')).not.toBeNull();
    expect(root.querySelector('.katex-html [style]')).not.toBeNull();
    expect(root.querySelector('.katex-html svg path')).not.toBeNull();
  });

  it('leaves prices alone and survives invalid TeX', () => {
    expect(dom('It costs $5 and $6 today').querySelector('.katex')).toBeNull();
    expect(() => renderMarkdown('$\\notacommand{$')).not.toThrow();
  });

  it('turns media: images into placeholders resolved later from the media table', () => {
    const id = 'a'.repeat(64);
    const img = dom(`![diagram](media:${id})`).querySelector('img');
    expect(img?.getAttribute('data-media-id')).toBe(id);
    expect(img?.getAttribute('alt')).toBe('diagram');
    expect(img?.hasAttribute('src')).toBe(false);
  });
});

describe('renderMarkdown never fetches remote resources', () => {
  it('replaces remote images, in Markdown or raw HTML, with a placeholder that has no source', () => {
    const root = dom(
      [
        '![diagram](https://example.invalid/a.png)',
        '<img src="//example.invalid/b.png" srcset="https://example.invalid/c.png 2x" alt="raw">',
        '<img src="data:image/png;base64,AAAA">',
      ].join('\n\n'),
    );
    const images = [...root.querySelectorAll('img')];
    expect(images).toHaveLength(3);
    for (const img of images) {
      expect(img.hasAttribute('src')).toBe(false);
      expect(img.hasAttribute('srcset')).toBe(false);
      expect(img.classList.contains('md-blocked')).toBe(true);
    }
    expect(images.map((i) => i.getAttribute('alt'))).toEqual([
      'Remote image not shown: diagram',
      'Remote image not shown: raw',
      'Remote image not shown',
    ]);
    expect(root.innerHTML).not.toMatch(/example\.invalid|data:image/);
  });

  it('drops a src smuggled onto a media: placeholder but keeps the placeholder', () => {
    const id = 'b'.repeat(64);
    const img = dom(
      `<img data-media-id="${id}" src="https://example.invalid/x.png">`,
    ).querySelector('img');
    expect(img?.getAttribute('data-media-id')).toBe(id);
    expect(img?.hasAttribute('src')).toBe(false);
  });

  it('removes media elements, SVG images and background attributes that would load a URL', () => {
    const html = renderMarkdown(
      [
        '<video src="https://example.invalid/v.mp4" poster="https://example.invalid/p.png"></video>',
        '<audio src="https://example.invalid/a.mp3"></audio>',
        '<picture><source srcset="https://example.invalid/s.png"><img src="https://example.invalid/i.png"></picture>',
        '<svg><image href="https://example.invalid/s.svg"/><use href="https://example.invalid/u.svg#x"/></svg>',
        '<table background="https://example.invalid/t.png"><tr><td>x</td></tr></table>',
      ].join('\n\n'),
    );
    expect(html).not.toContain('example.invalid');
    expect(html).not.toMatch(/<(video|audio|source|picture|image|use)\b/i);
  });
});
