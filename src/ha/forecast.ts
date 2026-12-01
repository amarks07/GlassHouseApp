import { useEffect, useState } from 'react';

import { useEntity, useHass } from './HomeAssistantProvider';

export type ForecastType = 'hourly' | 'daily';

export interface ForecastItem {
  datetime: string;
  condition: string;
  temperature: number;
  templow?: number;
  precipitation_probability?: number;
}

const DEMO_CONDITIONS = ['partlycloudy', 'cloudy', 'sunny', 'rainy', 'snowy', 'partlycloudy', 'sunny'];

function demoForecast(type: ForecastType, now: number, base: number): ForecastItem[] {
  if (type === 'hourly') {
    const start = new Date(now);
    start.setMinutes(0, 0, 0);
    return Array.from({ length: 24 }, (_, i) => {
      const t = new Date(start.getTime() + (i + 1) * 3600e3);
      const h = t.getHours();
      const swing = Math.round(6 * Math.sin(((h - 9) / 24) * 2 * Math.PI));
      return { datetime: t.toISOString(), condition: h < 6 || h > 19 ? (i % 5 === 0 ? 'cloudy' : 'clear-night') : DEMO_CONDITIONS[(i >> 2) % 7], temperature: base + swing, precipitation_probability: [0, 10, 20, 40, 10][i % 5] };
    });
  }
  const day = new Date(now);
  day.setHours(12, 0, 0, 0);
  return Array.from({ length: 7 }, (_, i) => ({
    datetime: new Date(day.getTime() + i * 86400e3).toISOString(),
    condition: DEMO_CONDITIONS[i % 7],
    temperature: base + 5 + ((i * 7) % 9) - 3,
    templow: base - 10 + ((i * 5) % 7),
    precipitation_probability: [10, 20, 0, 60, 80, 10, 0][i % 7],
  }));
}

/** Live forecast for a weather entity (Home Assistant's weather/subscribe_forecast). */
export function useForecast(entityId: string | undefined, type: ForecastType | null): ForecastItem[] {
  const { status, subscribeMessage } = useHass();
  const e = useEntity(entityId);
  const base = Math.round(Number(e?.attributes.temperature ?? 50));
  const [data, setData] = useState<{ key: string; items: ForecastItem[] }>({ key: '', items: [] });
  const key = `${entityId}|${type}|${status}`;

  useEffect(() => {
    if (!entityId || !type) return;
    let alive = true;
    if (status === 'demo') {
      const now = Date.now();
      Promise.resolve().then(() => alive && setData({ key, items: demoForecast(type, now, base) }));
      return () => {
        alive = false;
      };
    }
    if (status !== 'connected') return;
    let stop: (() => void) | undefined;
    subscribeMessage<{ type: ForecastType; forecast: ForecastItem[] | null }>((msg) => alive && setData({ key, items: msg.forecast ?? [] }), {
      type: 'weather/subscribe_forecast',
      entity_id: entityId,
      forecast_type: type,
    })
      .then((u) => (alive ? (stop = u) : u()))
      .catch(() => {});
    return () => {
      alive = false;
      stop?.();
    };
    // `key` covers entity, type and connection; base only shapes the demo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return data.key === key ? data.items : [];
}
