import { h } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import browser from 'webextension-polyfill';
import { browserFaviconUrl } from '../../../utils';

type TopSite = { url: string; title?: string };

function siteLetter(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '').charAt(0).toUpperCase() || '•';
  } catch {
    return '•';
  }
}

function QuickAccessItem({ site }: { site: TopSite }) {
  const [failed, setFailed] = useState(false);
  const favicon = failed ? undefined : browserFaviconUrl(site.url);

  return (
    <a href={site.url} title={site.title} class="nt-qa-item">
      {favicon ? (
        <img
          class="nt-qa-favicon"
          src={favicon}
          alt=""
          width="20"
          height="20"
          onError={() => setFailed(true)}
        />
      ) : (
        <span class="nt-qa-letter" aria-hidden="true">{siteLetter(site.url)}</span>
      )}
    </a>
  );
}

export function QuickAccessBar() {
  const [sites, setSites] = useState<TopSite[]>([]);

  useEffect(() => {
    browser.topSites.get()
      .then(all => setSites(all.slice(0, 6)))
      .catch((err) => console.warn('[QuickAccess] topSites unavailable:', err));
  }, []);

  if (sites.length === 0) return null;

  return (
    <div class="nt-quick-access">
      {sites.map(site => <QuickAccessItem key={site.url} site={site} />)}
    </div>
  );
}
