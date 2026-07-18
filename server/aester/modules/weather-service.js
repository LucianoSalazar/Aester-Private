import { callN8nAction } from '../n8n-client.js';
import { logModuleEvent, publicError } from './module-logger.js';

export async function weatherStatus() {
  try {
    const result = await callN8nAction('weather_request', { location: 'Santiago, Chile' });
    if (!result.ok) throw new Error(result.message || 'n8n weather failed');
    const weather = result.data?.weather || result.data || {};
    const current = weather.current_condition?.[0] || weather.current || weather;
    const area = weather.nearest_area?.[0] || result.data?.location || {};
    const city = area.areaName?.[0]?.value || area.name || weather.city || current.city || 'Santiago';
    const country = area.country?.[0]?.value || area.country || weather.country || current.country || 'Chile';
    const temp = Number(current.temp_C ?? current.temp ?? current.temperature ?? current.temperature_2m);
    if (!Number.isFinite(temp)) throw new Error('n8n devolvio clima sin temperatura');
    const condition = current.weatherDesc?.[0]?.value || current.condition || current.description
      || ({ 0: 'Despejado', 1: 'Mayormente despejado', 2: 'Parcialmente nublado', 3: 'Nublado' }[current.weather_code])
      || 'Sin detalle';
    await logModuleEvent('weather.status', { city, provider: 'n8n' });
    return {
      ok: true,
      state: 'ready',
      configured: true,
      provider: 'n8n',
      city,
      country,
      temp: Math.round(temp),
      feelsLike: Math.round(Number(current.FeelsLikeC ?? current.feelsLike ?? current.apparent_temperature ?? temp)),
      condition,
      humidity: current.humidity ?? current.relative_humidity_2m ?? null,
      wind: current.windspeedKmph ?? current.wind ?? current.wind_speed_10m ?? null,
      refreshedAt: new Date().toISOString(),
      message: 'Clima actualizado.',
    };
  } catch (error) {
    await logModuleEvent('weather.error', { error: publicError(error) });
    return { ok: false, state: 'error', configured: true, message: 'Clima no disponible.', error: publicError(error) };
  }
}
