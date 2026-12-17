import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppConfig, createPage, normalizeRoutes, executeRequest, extractRows, initialValues, normalizeOrigin, normalizeDomain, findAppForSite, upsertAppForSite, readPath, validateApp } from '../src/crud.js';

test('each domain has its own management system and updates preserve other domains', () => {
  const first = createAppConfig('https://webdev.example.com');
  first.fieldLabels.name = '員工姓名';
  first.pages.push(createPage(first.pages));
  const second = createAppConfig('https://portal.example.com');
  second.fieldLabels.name = '入口網站名稱';
  const apps = upsertAppForSite(upsertAppForSite([], first), second);
  assert.equal(apps.length, 2);
  assert.equal(findAppForSite(apps, 'https://portal.example.com/resource').id, second.id);
  assert.equal(findAppForSite(apps, 'http://WEBDEV.example.com:8080/staff').id, first.id);
  assert.equal(normalizeDomain('https://webdev.example.com./'), 'webdev.example.com');
  assert.equal(findAppForSite(apps, 'https://new.example.com'), undefined);
  assert.equal(findAppForSite(apps, 'chrome://extensions'), undefined);
  const updated = upsertAppForSite(apps, { ...second, name: '入口管理系統' });
  assert.deepEqual(updated[0], first);
  assert.equal(updated[1].name, '入口管理系統');
  assert.equal(updated[1].pages[0].path, '/page1');
  assert.throws(() => upsertAppForSite(updated, createAppConfig('http://portal.example.com:8080/admin')), /此網域已有管理系統/);
  assert.throws(() => upsertAppForSite(updated, { ...first, site: 'https://new.example.com' }), /目標網站已綁定/);
  assert.equal(updated.length, 2);
});

test('apps validate distinct SPA routes and CRUD endpoint configuration', () => {
  const app = createAppConfig('https://example.com/admin', true);
  assert.equal(normalizeOrigin(app.site), 'https://example.com');
  assert.equal(validateApp(app), '');
  const page = createPage(app.pages);
  app.pages.push(page);
  page.path = '/page1';
  assert.match(validateApp(app), /重複/);
  page.path = '/page2';
  page.apis.create.enabled = true;
  page.apis.create.url = '';
  assert.match(validateApp(app), /新增 API URL/);
  page.apis.create.enabled = false;
  assert.equal(validateApp(app), '');
  app.pages[0].path = '/employees';
  normalizeRoutes(app);
  assert.deepEqual(app.pages.map(item => item.path), ['/page1', '/page2']);
  assert.equal(createPage(app.pages).path, '/page3');
});

test('search requests automatically encode filters, repeated selections and zero values', async () => {
  const api = { method: 'GET', url: '/api/employees?fixed={{search.keyword}}', headers: '{}', body: '', credentials: 'include', autoQuery: true };
  const form = { keyword: 'A&B', roles: ['doctor', 'nurse'], empty: '', page: 0 };
  const result = await executeRequest(api, 'https://example.com', { form, search: form }, undefined, async (url, options) => {
    const parsed = new URL(url);
    assert.equal(parsed.pathname, '/api/employees');
    assert.equal(parsed.searchParams.get('fixed'), 'A&B');
    assert.equal(parsed.searchParams.get('keyword'), 'A&B');
    assert.deepEqual(parsed.searchParams.getAll('roles'), ['doctor', 'nurse']);
    assert.equal(parsed.searchParams.get('page'), '0');
    assert.equal(parsed.searchParams.has('empty'), false);
    assert.equal(options.credentials, 'include');
    assert.equal(options.body, undefined);
    return new Response('{"items":[{"id":1}]}');
  });
  assert.deepEqual(extractRows({ responsePath: 'items' }, result), [{ id: 1 }]);
});

test('mutation requests preserve row ID and typed form body values', async () => {
  const api = { method: 'PATCH', url: '/api/employees/{{row.id}}', headers: '{"X-Code":"{{form.code}}"}', body: '', credentials: 'include' };
  const form = { code: 'E01', active: false, count: 0 };
  await executeRequest(api, 'https://example.com', { row: { id: 'A/B' }, form }, form, async (url, options) => {
    assert.equal(url, 'https://example.com/api/employees/A%2FB');
    assert.equal(options.method, 'PATCH');
    assert.deepEqual(JSON.parse(options.body), form);
    assert.equal(options.headers.get('x-code'), 'E01');
    return new Response(null, { status: 204 });
  });
  const body = '{"qty":"{{form.count}}","active":"{{form.active}}"}';
  await executeRequest({ ...api, body }, 'https://example.com', { row: { id: 1 }, form }, form, async (_, options) => {
    assert.deepEqual(JSON.parse(options.body), { qty: 0, active: false });
    return new Response(null, { status: 204 });
  });
});

test('delete does not send a default body and errors propagate', async () => {
  const api = { method: 'DELETE', url: '/api/employees/{{row.id}}', headers: '{}', body: '' };
  await assert.rejects(executeRequest(api, 'https://example.com', { row: { id: 123 } }, undefined, async (_, options) => {
    assert.equal(options.body, undefined);
    return new Response('', { status: 403 });
  }), /HTTP 403/);
  await assert.rejects(executeRequest(api, 'https://example.com', { row: {} }, undefined, () => assert.fail('missing ID must stop request')), /找不到變數/);
});

test('edit fields map original nested values and list extraction checks response shape', () => {
  const fields = [
    { key: 'name', dataPath: 'profile.name', type: 'text', defaultValue: '' },
    { key: 'active', type: 'checkbox', defaultValue: 'true' },
    { key: 'quantity', type: 'number', defaultValue: '' },
    { key: 'roles', type: 'checkboxGroup', defaultValue: '' },
  ];
  const row = { profile: { name: '測試' }, active: false, quantity: 0, roles: ['doctor'] };
  assert.deepEqual(initialValues(fields, row), { name: '測試', active: false, quantity: 0, roles: ['doctor'] });
  assert.equal(readPath({ items: [row] }, 'items[0].profile.name'), '測試');
  assert.equal(readPath({}, '__proto__'), undefined);
  assert.throws(() => extractRows({ responsePath: 'items' }, { data: { items: {} } }), /物件陣列/);
});
