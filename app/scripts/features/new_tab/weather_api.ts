import browser from 'webextension-polyfill';
import { logger } from '../../utils';
import type { TemperatureUnit, WeatherProviderId } from './types';

export interface WeatherData {
  city: string;
  temp: number;
  feelsLike: number;
  humidity: number;
  weatherCode: number; // WMO code
}

const CACHE_TTL = 10 * 60 * 1000; // 10 minutes
const CACHE_PREFIX = 'weather_cache:';
const CACHE_INDEX_KEY = 'weather_cache_index';
const CACHE_MAX_ENTRIES = 50;
const CITY_MAX_LENGTH = 80;

// ─── Reading untyped JSON ─────────────────────────────────────────────────────

/** Walks a path through untyped data; undefined when any step is missing. */
function dig(value: unknown, ...path: (string | number)[]): unknown {
  let current = value;
  for (const key of path) {
    if (typeof current !== 'object' || current === null) return undefined;
    current = Reflect.get(current, key);
  }
  return current;
}

// Number("") and Number(null) are 0, so reject anything that isn't a real number.
function toNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return NaN;
}

function toCityName(value: unknown, fallback: string): string {
  return typeof value === 'string' && value ? value : fallback;
}

function isWeatherData(value: unknown): value is WeatherData {
  return typeof dig(value, 'city') === 'string'
    && ['temp', 'feelsLike', 'humidity', 'weatherCode'].every((key) => Number.isFinite(dig(value, key)));
}

async function fetchJson(url: string, label: string): Promise<unknown> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${label} failed: ${res.status}`);
  return res.json();
}

// ─── Cache ────────────────────────────────────────────────────────────────────

// Serializes index updates so concurrent fetches don't drop entries.
let cacheQueue: Promise<void> = Promise.resolve();

async function readCache(cacheKey: string): Promise<WeatherData | null> {
  const entry = (await browser.storage.local.get(cacheKey))[cacheKey];
  const data = dig(entry, 'data');
  const isFresh = Date.now() - toNumber(dig(entry, 'ts')) < CACHE_TTL;
  return isFresh && isWeatherData(data) ? data : null;
}

async function loadCacheIndex(): Promise<string[]> {
  const stored = (await browser.storage.local.get(CACHE_INDEX_KEY))[CACHE_INDEX_KEY];
  if (Array.isArray(stored)) return stored.filter((key): key is string => typeof key === 'string');

  // No index yet: adopt entries written by versions that predate it, oldest first.
  const all = await browser.storage.local.get(null);
  const timestamp = (entry: unknown) => toNumber(dig(entry, 'ts')) || 0;
  return Object.entries(all)
    .filter(([key]) => key.startsWith(CACHE_PREFIX))
    .sort(([, a], [, b]) => timestamp(a) - timestamp(b))
    .map(([key]) => key);
}

// Bounds weather_cache:* keys by evicting the oldest via an index key.
function writeCache(cacheKey: string, data: WeatherData): Promise<void> {
  cacheQueue = cacheQueue.then(async () => {
    // Best-effort: storage failure must not fail the fetch.
    try {
      await browser.storage.local.set({ [cacheKey]: { data, ts: Date.now() } });

      const index = (await loadCacheIndex()).filter((key) => key !== cacheKey);
      index.push(cacheKey);
      const evicted = index.splice(0, Math.max(0, index.length - CACHE_MAX_ENTRIES));

      await browser.storage.local.set({ [CACHE_INDEX_KEY]: index });
      if (evicted.length > 0) await browser.storage.local.remove(evicted);
    } catch (e) {
      logger('Weather cache write failed:', e);
    }
  });
  return cacheQueue;
}

// ─── Providers ────────────────────────────────────────────────────────────────

// wttr.in uses its own code set; map to WMO equivalents used by open-meteo.
const WTTR_TO_WMO: Record<number, number> = {
  113: 0,   // Sunny/Clear
  116: 2,   // Partly cloudy
  119: 3,   // Cloudy
  122: 3,   // Overcast
  143: 45,  // Mist
  176: 80,  // Patchy rain
  179: 85,  // Patchy snow
  182: 68,  // Patchy sleet
  185: 66,  // Patchy freezing drizzle
  200: 95,  // Thundery outbreaks
  227: 71,  // Blowing snow
  230: 75,  // Blizzard
  248: 45,  // Fog
  260: 48,  // Freezing fog
  263: 51,  // Light drizzle
  266: 53,  // Moderate drizzle
  281: 56,  // Freezing drizzle
  284: 57,  // Heavy freezing drizzle
  293: 61,  // Patchy light rain
  296: 61,  // Light rain
  299: 63,  // Moderate rain
  302: 65,  // Heavy rain
  305: 63,  // Heavy rain at times
  308: 65,  // Torrential rain
  311: 68,  // Light sleet
  314: 67,  // Heavy sleet
  317: 68,  // Light sleet showers
  320: 67,  // Heavy sleet showers
  323: 71,  // Patchy light snow
  326: 71,  // Light snow
  329: 73,  // Patchy moderate snow
  332: 73,  // Moderate snow
  335: 75,  // Patchy heavy snow
  338: 75,  // Heavy snow
  350: 77,  // Ice pellets
  353: 80,  // Light rain shower
  356: 81,  // Moderate/heavy rain shower
  359: 82,  // Torrential rain shower
  362: 68,  // Light sleet shower
  365: 67,  // Heavy sleet shower
  368: 85,  // Light snow shower
  371: 86,  // Heavy snow shower
  374: 77,  // Light ice pellet shower
  377: 77,  // Heavy ice pellet shower
  386: 95,  // Light rain with thunder
  389: 95,  // Heavy rain with thunder
  392: 95,  // Light snow with thunder
  395: 99,  // Heavy snow with thunder
};

async function fetchWttr(city: string, unit: TemperatureUnit): Promise<WeatherData> {
  const data = await fetchJson(`https://wttr.in/${encodeURIComponent(city)}?format=j1`, 'wttr fetch');
  const current = dig(data, 'current_condition', 0);
  const code = toNumber(dig(current, 'weatherCode'));
  return {
    city: toCityName(dig(data, 'nearest_area', 0, 'areaName', 0, 'value'), city),
    temp: toNumber(dig(current, unit === 'F' ? 'temp_F' : 'temp_C')),
    feelsLike: toNumber(dig(current, unit === 'F' ? 'FeelsLikeF' : 'FeelsLikeC')),
    humidity: toNumber(dig(current, 'humidity')),
    weatherCode: Number.isFinite(code) ? WTTR_TO_WMO[code] ?? 0 : NaN,
  };
}

async function locate(city: string): Promise<{ lat: number; lon: number; name: string }> {
  let lat: number, lon: number, name: string;
  if (city) {
    const data = await fetchJson(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`,
      'Geocoding',
    );
    const match = dig(data, 'results', 0);
    if (!match) throw new Error('City not found');
    lat = toNumber(dig(match, 'latitude'));
    lon = toNumber(dig(match, 'longitude'));
    name = toCityName(dig(match, 'name'), city);
  } else {
    const data = await fetchJson('https://ipinfo.io/json', 'IP geolocation');
    const [latText, lonText] = String(dig(data, 'loc') ?? '').split(',');
    lat = toNumber(latText);
    lon = toNumber(lonText);
    name = toCityName(dig(data, 'city'), 'Unknown');
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error('Location has no coordinates');
  return { lat, lon, name };
}

async function fetchOpenMeteo(city: string, unit: TemperatureUnit): Promise<WeatherData> {
  const { lat, lon, name } = await locate(city);
  const unitParam = unit === 'F' ? 'fahrenheit' : 'celsius';
  const data = await fetchJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code&temperature_unit=${unitParam}`,
    'Weather fetch',
  );
  const current = dig(data, 'current');
  return {
    city: name,
    temp: Math.round(toNumber(dig(current, 'temperature_2m'))),
    feelsLike: Math.round(toNumber(dig(current, 'apparent_temperature'))),
    humidity: toNumber(dig(current, 'relative_humidity_2m')),
    weatherCode: toNumber(dig(current, 'weather_code')),
  };
}

/** Runs in the background, which is not subject to page CORS. */
export async function handleFetchWeather(
  provider: WeatherProviderId,
  city: string,
  unit: TemperatureUnit,
): Promise<WeatherData> {
  const normalizedCity = Array.from(city.trim()).slice(0, CITY_MAX_LENGTH).join('');
  const cacheKey = `${CACHE_PREFIX}${provider}:${normalizedCity.toLowerCase()}:${unit}`;
  const cached = await readCache(cacheKey);
  if (cached) return cached;

  const result = await (provider === 'wttr' ? fetchWttr : fetchOpenMeteo)(normalizedCity, unit);
  if (!isWeatherData(result)) throw new Error(`Bad ${provider} response`);
  await writeCache(cacheKey, result);
  return result;
}
