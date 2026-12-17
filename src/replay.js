import { normalizeOrigin } from './crud.js';

// Browser-managed headers must be supplied by the browser. Application
// headers are scoped to a captured endpoint for the lifetime of its tab.
const excluded = new Set([
  'x-request-id', 'x-correlation-id', 'x-trace-id', 'x-span-id',
  'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto',
  'x-forwarded-port', 'x-real-ip',
]);
const applicationHeaders = new Set([
  'accept', 'content-type', 'authorization', 'api-key', 'apikey',
  'access-token', 'token', 'csrf-token', 'client-id', 'tenant-id',
  'clientid', 'tenantid', 'appkey', 'app-key',
]);

export function replayHeaders(headers = {}) {
  return Object.fromEntries(Object.entries(headers).flatMap(([name, value]) => {
    const key = name.toLowerCase();
    if (excluded.has(key) || !(applicationHeaders.has(key) || key.startsWith('x-'))) return [];
    if (typeof value !== 'string' || value.length > 16_384 || /[\r\n]/.test(value)) return [];
    return [[key, value]];
  }));
}

export function requestSentCookies(headers = {}, associatedCookies = []) {
  return Object.entries(headers).some(([name, value]) => name.toLowerCase() === 'cookie' && Boolean(value))
    || associatedCookies.some((item) => item.blockedReasons?.length === 0);
}

export function replayStorageKey(tabId) {
  return 'reset.capture.headers.' + tabId;
}

export function apiTarget(api, baseOrigin) {
  try {
    const url = new URL(api.url.replace(/\{\{[^{}]+\}\}/g, 'value'), baseOrigin);
    return normalizeOrigin(url.href) ? url : null;
  } catch { return null; }
}

export function hostPattern(url) {
  return url.protocol + '//' + url.hostname + '/*';
}

export function externalApiPermissions(app) {
  const origins = new Set();
  for (const page of app.pages) {
    for (const api of Object.values(page.apis)) {
      if (!api.enabled || !api.url) continue;
      const url = apiTarget(api, app.site);
      if (url && url.origin !== normalizeOrigin(app.site)) origins.add(hostPattern(url));
    }
  }
  return [...origins];
}

function matchesEndpoint(api, sourceOrigin, capture) {
  const marker = '__reset_dynamic_path__';
  const target = apiTarget(api, sourceOrigin);
  if (!target || capture.method !== api.method || capture.origin !== target.origin) return false;
  const path = new URL(api.url.replace(/\{\{[^{}]+\}\}/g, marker), sourceOrigin).pathname;
  const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = '^' + path.split(marker).map(escape).join('[^/]+') + '$';
  return new RegExp(pattern).test(capture.path);
}

export function scopedReplay(vault, sourceOrigin, api) {
  if (!vault || vault.site !== sourceOrigin || (!api.captured && !api.captureId)) return null;
  if (api.capturedUrl && api.url !== api.capturedUrl) return null;
  const direct = vault.records?.[api.captureId];
  if (direct && matchesEndpoint(api, sourceOrigin, direct)) return direct;
  // Re-detecting an API after an extension reload refreshes session credentials
  // without requiring the user to import and rename the same fields again.
  return Object.values(vault.records || {})
    .filter((capture) => matchesEndpoint(api, sourceOrigin, capture))
    .sort((a, b) => (b.capturedAt || 0) - (a.capturedAt || 0))[0] || null;
}

