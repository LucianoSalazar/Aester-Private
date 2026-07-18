import assert from 'node:assert/strict';
import { classifyIntegrationAction, validateIntegrationParameters } from '../actions/action-registry.js';

const route = classifyIntegrationAction('Crea un borrador en Gmail dirigido a test@example.com, con asunto Validacion y mensaje: contenido exacto. No lo envies.');
assert.equal(route.data.action, 'gmail_draft');
const valid = validateIntegrationParameters(route.data.action, route.data.parameters);
assert.equal(valid.ok, true);
assert.deepEqual(valid.parameters, {
  to: 'test@example.com',
  subject: 'Validacion',
  message: 'contenido exacto. No lo envies.',
});

const missingRecipient = validateIntegrationParameters('gmail_draft', { subject: 'Sin destino', message: 'contenido' });
assert.equal(missingRecipient.ok, false);
assert.equal(missingRecipient.error_type, 'INVALID_PARAMETERS');
assert.ok(missingRecipient.issues.includes('destinatario Gmail valido requerido'));

const emptyBody = validateIntegrationParameters('gmail_draft', { to: 'test@example.com', subject: 'Sin cuerpo', message: '' });
assert.equal(emptyBody.ok, false);
assert.ok(emptyBody.issues.includes('mensaje Gmail requerido'));

const weather = validateIntegrationParameters('weather_request', { location: 'Santiago, Chile', forecast_days: 3 });
assert.equal(weather.ok, true);
assert.equal(weather.parameters.forecast_days, 3);
assert.equal(weather.parameters.units, 'metric');

console.log('gmail and weather parameter validation tests ok');
