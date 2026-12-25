import { h } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import { ToggleRow } from '../fields';
import type { PicsumSettings } from '../types';

// Unique per page-load - ensures "every new tab" mode gets a fresh random image
// instead of hitting the browser cache for the same bare URL.
const SESSION_SEED = `s${Date.now()}`;
const PREFETCH_KEY = 'picsum_prefetch_v1';
const QUOTA_KEY = 'picsum_quota_v1';
const NAV_OFFSET_KEY = 'picsum_nav_offset_v1';
const DAILY_CAP = 100; // soft cap on unique image fetches per UTC day

export function readNavOffset(): number {
  try {
    const offset = Number(localStorage.getItem(NAV_OFFSET_KEY));
    return Number.isInteger(offset) ? offset : 0;
  } catch { return 0; }
}

export function writeNavOffset(offset: number): void {
  try { localStorage.setItem(NAV_OFFSET_KEY, String(offset)); } catch {}
}

interface PrefetchEntry { current: string; next: string | null; }
interface QuotaEntry { day: string; urls: string[]; }

function today(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
}

function readQuota(): QuotaEntry {
  try {
    const parsed: Partial<QuotaEntry> | null = JSON.parse(localStorage.getItem(QUOTA_KEY) ?? 'null');
    if (parsed?.day === today() && Array.isArray(parsed.urls)) {
      return { day: parsed.day, urls: parsed.urls };
    }
  } catch {}
  return { day: today(), urls: [] };
}

function quotaAllows(url: string): boolean {
  const q = readQuota();
  if (q.urls.includes(url)) return true; // already counted
  return q.urls.length < DAILY_CAP;
}

function recordQuota(url: string): void {
  const q = readQuota();
  if (q.urls.includes(url)) return;
  if (q.urls.length >= DAILY_CAP) return; // hard guard
  q.urls.push(url);
  try { localStorage.setItem(QUOTA_KEY, JSON.stringify(q)); } catch {}
}

function buildUrl(settings: PicsumSettings, bucket: number): string {
  const baseSeed = settings.seed.trim();
  let seed: string;
  if (baseSeed) seed = bucket !== 0 ? `${baseSeed}-${bucket}` : baseSeed;
  else if (settings.refreshInterval > 0) seed = `r-${bucket}`;
  // The nav offset outlives the page, so it must not replace the per-page seed.
  else seed = bucket !== 0 ? `${SESSION_SEED}-${bucket}` : SESSION_SEED;

  const params: string[] = [];
  if (settings.blur > 0) params.push(`blur=${settings.blur}`);
  if (settings.grayscale) params.push('grayscale');
  const url = `https://picsum.photos/seed/${encodeURIComponent(seed)}/1920/1080`;
  return params.length ? `${url}?${params.join('&')}` : url;
}

function readPrefetch(): PrefetchEntry | null {
  try {
    const parsed: Partial<PrefetchEntry> | null = JSON.parse(localStorage.getItem(PREFETCH_KEY) ?? 'null');
    return typeof parsed?.current === 'string' ? { current: parsed.current, next: parsed.next ?? null } : null;
  } catch { return null; }
}

function writePrefetch(entry: PrefetchEntry): void {
  try { localStorage.setItem(PREFETCH_KEY, JSON.stringify(entry)); } catch {}
}

/** Current time, updated whenever a refresh interval elapses while the page is visible. */
function useRefreshTime(intervalMs: number, paused: boolean): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (intervalMs <= 0 || paused) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sync = () => {
      clearTimeout(timer);
      if (document.hidden) return; // resumes on visibilitychange
      const t = Date.now();
      setNow(t);
      timer = setTimeout(sync, intervalMs - (t % intervalMs));
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [intervalMs, paused]);

  return now;
}

export function PicsumBackground({ settings, navOffset, paused }: {
  settings: PicsumSettings;
  navOffset: number;
  paused: boolean;
}) {
  const [url, setUrl] = useState('');
  const [loaded, setLoaded] = useState(false);

  const intervalMs = settings.refreshInterval * 60 * 1000;
  const now = useRefreshTime(intervalMs, paused);
  const bucket = (intervalMs > 0 ? Math.floor(now / intervalMs) : 0) + navOffset;
  const target = buildUrl(settings, bucket);
  // Without a shared seed the next page picks its own image, so prefetching would only use up quota.
  const nextTarget = intervalMs > 0 || settings.seed.trim() ? buildUrl(settings, bucket + 1) : null;

  useEffect(() => {
    let active = true;
    const cached = readPrefetch();

    // Daily cap: if exceeded and target not already counted, keep last image.
    if (!quotaAllows(target)) {
      if (cached) {
        setUrl(cached.current);
        setLoaded(true);
      }
      return;
    }

    // Instant paint if prefetched URL matches target (browser HTTP cache should hold it).
    if (cached && (cached.current === target || cached.next === target)) {
      setUrl(target);
      setLoaded(true);
    } else {
      setLoaded(false);
    }

    const img = new Image();
    img.onload = () => {
      if (!active) return;
      recordQuota(target);
      setUrl(target);
      setLoaded(true);
      writePrefetch({ current: target, next: null });
      // Prefetch next image only if quota allows.
      if (nextTarget && quotaAllows(nextTarget)) {
        const pre = new Image();
        pre.onload = () => {
          recordQuota(nextTarget);
          writePrefetch({ current: target, next: nextTarget });
        };
        pre.src = nextTarget;
      }
    };
    // Offline or blocked: bring the previous photo back instead of staying blank.
    img.onerror = () => { if (active && url) setLoaded(true); };
    img.src = target;
    return () => { active = false; };
  }, [target, nextTarget]);

  return (
    <div
      class={`nt-background nt-background-img${loaded ? ' nt-bg-loaded' : ''}`}
      style={url ? { backgroundImage: `url("${url}")` } : {}}
    />
  );
}

export function PicsumSettingsUI({ settings, onChange }: {
  settings: PicsumSettings;
  onChange: (s: PicsumSettings) => void;
}) {
  return (
    <div class="nt-fields">
      <div class="nt-field">
        <label class="tg-label">Seed</label>
        <input
          type="text"
          value={settings.seed}
          class="tg-input"
          placeholder="random if empty"
          onInput={(e) => onChange({ ...settings, seed: e.currentTarget.value })}
        />
        <span class="settings-row-hint">Any word. Same seed always picks the same image series.</span>
      </div>
      <div class="nt-field">
        <label class="tg-label">Blur: {settings.blur}</label>
        <input
          type="range"
          min="0"
          max="10"
          value={settings.blur}
          class="nt-range"
          onInput={(e) => onChange({ ...settings, blur: Number(e.currentTarget.value) })}
        />
      </div>
      <ToggleRow
        label="Grayscale"
        checked={settings.grayscale}
        onChange={(grayscale) => onChange({ ...settings, grayscale })}
      />
      <div class="nt-field">
        <label class="tg-label">Show a new photo</label>
        <select
          class="nt-provider-select"
          value={settings.refreshInterval}
          onChange={(e) => onChange({ ...settings, refreshInterval: Number(e.currentTarget.value) })}
        >
          <option value={0}>Every new tab</option>
          <option value={5}>Every 5 minutes</option>
          <option value={15}>Every 15 minutes</option>
          <option value={60}>Every hour</option>
          <option value={1440}>Every day</option>
          <option value={10080}>Every week</option>
        </select>
      </div>
    </div>
  );
}
