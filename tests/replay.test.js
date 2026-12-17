import test from 'node:test';
import assert from 'node:assert/strict';
import { executeRequest } from '../src/crud.js';
import { externalApiPermissions, replayHeaders, requestSentCookies, scopedReplay } from '../src/replay.js';

test('recorded Headers exclude cookies, browser-controlled and tracing headers', () => {
  const captured = replayHeaders({
    Authorization: 'Bearer fixture',
    'X-Clinic': 'fixture-clinic',
    Cookie: 'secret-cookie',
    Origin: 'https://example.com',
    'Sec-Fetch-Site': 'same-site',
    'X-Request-Id': 'temporary',
  });
  assert.deepEqual(captured, { authorization: 'Bearer fixture', 'x-clinic': 'fixture-clinic' });
  assert.equal(requestSentCookies({ Cookie: 'cookie' }), true);
  assert.equal(requestSentCookies({}, [{ blockedReasons: ['SameSiteStrict'] }]), false);
});

test('session Headers can only follow the original configured API endpoint', () => {
  const vault = { site: 'https://site.example', records: { captured: { method: 'GET', origin: 'https://api.example', path: '/items', headers: { authorization: 'Bearer fixture' } } } };
  const api = { method: 'GET', url: 'https://api.example/items', captureId: 'captured', capturePath: '/items', capturedUrl: 'https://api.example/items' };
  assert.deepEqual(scopedReplay(vault, vault.site, api).headers, { authorization: 'Bearer fixture' });
  assert.deepEqual(scopedReplay(vault, vault.site, { ...api, url: 'https://other.example/items' }), null);
  assert.deepEqual(scopedReplay(vault, vault.site, { ...api, method: 'POST' }), null);
  assert.deepEqual(scopedReplay(vault, 'https://another.example', api), null);
  assert.deepEqual(externalApiPermissions({ site: vault.site, pages: [{ apis: { list: { ...api, enabled: true }, another: { ...api, enabled: true, url: '/other' }, disabled: { ...api, enabled: false, url: 'https://unused.example' } } }] }), ['https://api.example/*']);
});

test('manual Headers override temporary Headers, and network failures have an actionable code', async () => {
  const api = { method: 'GET', url: 'https://api.example/items', headers: '{"authorization":"Bearer override"}', runtimeHeaders: { Authorization: 'Bearer captured', 'X-Clinic': 'fixture' }, credentials: 'same-origin' };
  await executeRequest(api, 'https://site.example', {}, undefined, async (_, init) => {
    assert.equal(init.headers.get('authorization'), 'Bearer override');
    assert.equal(init.headers.get('x-clinic'), 'fixture');
    return new Response('[]');
  });
  await assert.rejects(executeRequest(api, 'https://site.example', {}, undefined, async () => { throw new TypeError('Failed to fetch'); }), (error) => error.code === 'NETWORK_FAILED' && error.message.includes('https://api.example/items'));
});

test('re-detecting a saved legacy endpoint refreshes scoped Headers without replacing the config', () => {
  const vault = { site: 'https://site.example', records: {
    latest: { origin: 'https://api.example', method: 'PATCH', path: '/items/42', capturedAt: 2, credentials: 'same-origin', headers: { authorization: 'Bearer fresh' } },
  } };
  const api = { captured: true, method: 'PATCH', url: 'https://api.example/items/{{row.id}}' };
  assert.equal(scopedReplay(vault, vault.site, api).headers.authorization, 'Bearer fresh');
  assert.equal(scopedReplay(vault, vault.site, { ...api, url: 'https://api.example/other/{{row.id}}' }), null);
});
