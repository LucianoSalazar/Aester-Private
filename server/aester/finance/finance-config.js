export const FINANCE_WEB_URL = 'https://script.google.com/macros/s/AKfycbxmgPeAz7qoxqDnMb3Te9B24MW9WwiFHK7T8RbmnowrulcEFARoJwPqxZJnhjwNBeIoQQ/exec';

export const FINANCE_MOBILE_URL = process.env.AESTER_FINANCE_MOBILE_URL || FINANCE_WEB_URL;
export const FINANCE_DEFAULT_URL = FINANCE_WEB_URL;

export function mobileUsesFallback() {
  return !process.env.AESTER_FINANCE_MOBILE_URL || FINANCE_MOBILE_URL === FINANCE_WEB_URL;
}

function isMobileUserAgent(userAgent = '') {
  return /\b(android|iphone|ipad|ipod|mobile|windows phone)\b/i.test(String(userAgent || ''));
}

export function getFinanceUrl(options = {}) {
  const device = String(options.device || 'default').toLowerCase();
  if (device === 'mobile') return FINANCE_MOBILE_URL;
  if (device === 'desktop' || device === 'web') return FINANCE_WEB_URL;
  if (device === 'auto' && isMobileUserAgent(options.userAgent)) return FINANCE_MOBILE_URL;
  return FINANCE_DEFAULT_URL;
}

export function financeLinkStatus(options = {}) {
  return {
    financeWebUrl: FINANCE_WEB_URL,
    financeMobileUrl: FINANCE_MOBILE_URL,
    financeDefaultUrl: getFinanceUrl(options),
    mobileReady: true,
    mobileUsesFallback: mobileUsesFallback(),
  };
}
