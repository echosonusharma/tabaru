import { h } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import { broadcastMsgToServiceWorker } from '../../../utils';
import type { WeatherWidgetConfig, EffectId } from '../types';
import type { WeatherData } from '../weather_api';

function wmoToEffect(code: number): EffectId {
  if (code === 0) return 'stars';             // clear sky
  if (code <= 3)  return 'none';              // cloudy
  if (code <= 48) return 'fog';               // fog / rime fog
  if (code <= 67) return 'rain';              // drizzle + rain
  if (code <= 77) return 'snow';              // snow fall + grains
  if (code <= 82) return 'rain';              // rain showers
  if (code <= 86) return 'snow';              // snow showers
  return 'storm';                             // thunderstorm
}

function wmoEmoji(code: number): string {
  if (code === 0) return '☀️';
  if (code <= 2) return '🌤️';
  if (code === 3) return '☁️';
  if (code <= 48) return '🌫️';
  if (code <= 55) return '🌦️';
  if (code <= 65) return '🌧️';
  if (code <= 77) return '❄️';
  if (code <= 82) return '🌧️';
  if (code <= 86) return '❄️';
  return '⛈️';
}

async function fetchWeather(config: WeatherWidgetConfig): Promise<WeatherData> {
  const result = await broadcastMsgToServiceWorker({
    action: 'fetchWeather',
    data: { provider: config.provider, city: config.city, unit: config.unit },
  });
  if (!result) throw new Error('no result');
  if ('error' in result) throw new Error(result.error);
  return result;
}

function resolveEffect(config: WeatherWidgetConfig, weatherCode: number | null): EffectId {
  if (!config.enableEffects) return 'none';
  if (config.effectOverride !== 'auto') return config.effectOverride;
  return weatherCode === null ? 'none' : wmoToEffect(weatherCode);
}

export function WeatherWidget({ config, onEffectChange }: {
  config: WeatherWidgetConfig;
  onEffectChange: (effect: EffectId) => void;
}) {
  const [data, setData] = useState<WeatherData | null>(null);
  const [failed, setFailed] = useState(false);

  const effect = resolveEffect(config, data?.weatherCode ?? null);
  useEffect(() => onEffectChange(effect), [effect]);
  useEffect(() => () => onEffectChange('none'), []);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setFailed(false);

    fetchWeather(config)
      .then((d) => { if (!cancelled) setData(d); })
      .catch((e) => {
        console.warn('[Weather] unavailable:', e);
        if (!cancelled) setFailed(true);
      });

    return () => { cancelled = true; };
  }, [config.city, config.unit, config.provider]);

  if (failed) return <div class="nt-weather nt-weather-error">Weather unavailable</div>;
  if (!data) return null;

  return (
    <div class="nt-weather">
      <div class="nt-weather-top">
        <span class="nt-weather-city">{data.city}</span>
        <span class="nt-weather-icon">{wmoEmoji(data.weatherCode)}</span>
        <span class="nt-weather-temp">{data.temp}°{config.unit}</span>
      </div>
      <div class="nt-weather-details">
        {config.showFeelsLike && (
          <div class="nt-weather-row">
            <span class="nt-weather-val">{data.feelsLike}°</span>
            <span class="nt-weather-label">Feels like</span>
          </div>
        )}
        {config.showHumidity && (
          <div class="nt-weather-row">
            <span class="nt-weather-val">{data.humidity}%</span>
            <span class="nt-weather-label">Humidity</span>
          </div>
        )}
      </div>
    </div>
  );
}
