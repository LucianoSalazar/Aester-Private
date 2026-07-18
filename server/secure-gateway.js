import { assertGatewayConfig, createSecureGateway, loadGatewayConfig } from './secure-gateway/app.js';
import { safeGatewayLog } from './secure-gateway/security.js';

const config = assertGatewayConfig(loadGatewayConfig());
const { app } = createSecureGateway({ config });

app.listen(config.port, config.host, () => {
  safeGatewayLog('GATEWAY_STARTED', { host: config.host, port: config.port, rate_limit: config.rateLimit, rate_window_ms: config.rateWindowMs });
});
