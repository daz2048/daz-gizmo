import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { useDisplayName } from '../profile/name.ts';
import { PUBLIC_REPOSITORY_URL, siteUrl } from './site.ts';

const CONTENT_ATTRIBUTE = 'content';

function meta(selector: string, attributes: Record<string, string>, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement('meta');
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    document.head.append(element);
  }
  element.setAttribute(CONTENT_ATTRIBUTE, content);
}

function canonical(href: string | undefined) {
  let element = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!href) {
    element?.remove();
    return;
  }
  if (!element) {
    element = document.createElement('link');
    element.rel = 'canonical';
    document.head.append(element);
  }
  element.href = href;
}

export function PageMetadata() {
  const { t, i18n } = useTranslation(['common', 'about']);
  const { pathname } = useLocation();
  const { short, custom } = useDisplayName();

  useEffect(() => {
    const about = pathname.replace(/\/+$/, '') === '/about';
    const indexable = pathname === '/' || about;
    const title = about ? t('about:meta.title') : t('common:meta.title');
    const description = about ? t('about:meta.description') : t('common:meta.description');
    const url = siteUrl(import.meta.env.BASE_URL, about ? 'about/' : '');
    const image = siteUrl(import.meta.env.BASE_URL, 'icons/icon-512.png');
    const displayedTitle =
      custom && !about ? title.replace(/^Julia Studyfox/, `${short} Studyfox`) : title;

    document.title = displayedTitle;
    meta('meta[name="description"]', { name: 'description' }, description);
    meta('meta[name="robots"]', { name: 'robots' }, indexable ? 'index,follow' : 'noindex,follow');
    meta('meta[property="og:title"]', { property: 'og:title' }, displayedTitle);
    meta('meta[property="og:description"]', { property: 'og:description' }, description);
    meta('meta[property="og:type"]', { property: 'og:type' }, 'website');
    meta('meta[property="og:url"]', { property: 'og:url' }, url);
    meta('meta[property="og:image"]', { property: 'og:image' }, image);
    meta('meta[property="og:site_name"]', { property: 'og:site_name' }, 'Julia Studyfox');
    meta('meta[name="twitter:card"]', { name: 'twitter:card' }, 'summary');
    meta('meta[name="twitter:title"]', { name: 'twitter:title' }, displayedTitle);
    meta('meta[name="twitter:description"]', { name: 'twitter:description' }, description);
    meta('meta[name="twitter:image"]', { name: 'twitter:image' }, image);
    canonical(indexable ? url : undefined);

    const structuredData = document.head.querySelector<HTMLScriptElement>(
      'script[data-seo="structured-data"]',
    );
    if (structuredData) {
      structuredData.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'Julia Studyfox',
        alternateName: 'Studyfox',
        url,
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Web',
        browserRequirements: 'Requires a modern web browser',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'GBP' },
        sameAs: PUBLIC_REPOSITORY_URL,
        description,
      });
    }
  }, [custom, i18n.language, pathname, short, t]);

  return null;
}
