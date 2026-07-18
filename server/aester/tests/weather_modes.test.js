import assert from 'node:assert/strict';
import { classifyIntegrationAction, validateIntegrationParameters } from '../actions/action-registry.js';

const current = classifyIntegrationAction('Dime el clima en Santiago.');
assert.equal(current.data.action, 'weather_request');
assert.equal(current.data.parameters.weather_mode, 'current');
assert.equal(current.data.parameters.location, 'Santiago');

const tomorrow = classifyIntegrationAction('¿Cómo estará mañana?');
assert.equal(tomorrow.data.action, 'weather_request');
assert.equal(tomorrow.data.parameters.weather_mode, 'forecast');
assert.equal(tomorrow.data.parameters.target_day, 1);
assert.equal(tomorrow.data.parameters.forecast_days, 2);
assert.equal(tomorrow.data.parameters.location, 'Santiago, Chile');

const threeDays = classifyIntegrationAction('Dame el pronóstico de tres días.');
assert.equal(threeDays.data.parameters.weather_mode, 'forecast');
assert.equal(threeDays.data.parameters.forecast_days, 3);
assert.equal(threeDays.data.parameters.location, 'Santiago, Chile');

const rain = classifyIntegrationAction('¿Va a llover en Santiago?');
assert.equal(rain.data.parameters.weather_mode, 'forecast');
assert.equal(rain.data.parameters.location, 'Santiago');

const status = classifyIntegrationAction('Estado del proveedor de clima.');
assert.equal(status.data.parameters.weather_mode, 'status');

const validated = validateIntegrationParameters('weather_request', threeDays.data.parameters);
assert.equal(validated.ok, true);
assert.equal(validated.parameters.forecast_days, 3);

console.log('weather mode routing tests ok');
