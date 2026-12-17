import test from 'node:test';
import assert from 'node:assert/strict';
import { describeRequest, describeResponse, importCapture } from '../src/capture.js';
import { createAppConfig, executeRequest, fieldsForOperation, formForApi, initialValues, normalizeRoutes, searchFieldsForApi } from '../src/crud.js';
import { tableColumns } from '../src/table.js';

const site = 'https://example.com';
const listCapture = (query, rows = [{ id: 1, mobilePhone: '0911111111', name: 'Alpha' }]) => ({
  ...describeRequest({ method: 'GET', url: site + '/api/items?' + query }),
  response: describeResponse({ items: rows }, { includePreview: true }),
});

test('captured search defaults, explicit empty parameters and required fields preserve phone strings', async () => {
  const app = createAppConfig(site);
  const page = app.pages[0];
  importCapture(app, page.id, listCapture('page=0&size=10&mobilePhone=0911111111&sort=&token=private-auth'));
  const fields = searchFieldsForApi(page);
  const byKey = (key) => fields.find((field) => field.key === key);
  assert.equal(byKey('page').defaultValue, '0');
  assert.equal(byKey('page').required, true);
  assert.equal(byKey('mobilePhone').defaultValue, '0911111111');
  assert.equal(byKey('mobilePhone').required, true);
  assert.equal(byKey('sort').required, false);
  assert.equal(byKey('token').defaultValue, '');
  assert.equal(JSON.stringify(app).includes('private-auth'), false);
  const values = initialValues(fields);
  values.mobilePhone = '0922222222';
  values.token = 'manual-token';
  const form = formForApi(fields, values);
  await executeRequest({ ...page.apis.list, url: '/api/items?mobilePhone=stale' }, site, { form }, undefined, async (url) => {
    const params = new URL(url).searchParams;
    assert.deepEqual(params.getAll('mobilePhone'), ['0922222222']);
    assert.equal(params.get('page'), '0');
    assert.equal(params.get('size'), '10');
    assert.equal(params.get('sort'), '');
    return new Response('[]');
  });
});

test('default merge repairs and retains query bindings, while replacing stops sending omitted fields', async () => {
  let app = createAppConfig(site);
  let page = app.pages[0];
  importCapture(app, page.id, listCapture('page=0&mobilePhone=0911111111'));
  // Reproduce a saved setting from before the binding repair.
  page.apis.list.queryBindings = page.apis.list.queryBindings.filter(binding => binding.name !== 'mobilePhone');
  app = normalizeRoutes(JSON.parse(JSON.stringify(app)));
  page = app.pages[0];
  assert.ok(page.apis.list.queryBindings.some(binding => binding.name === 'mobilePhone'));
  importCapture(app, page.id, listCapture('page=0&name=Beta', [{ id: 2, name: 'Beta' }]));
  assert.ok(page.apis.list.queryBindings.some(binding => binding.name === 'mobilePhone'));
  assert.equal(page.searchFields.find(field => field.key === 'mobilePhone').defaultValue, '');
  assert.equal(page.searchFields.find(field => field.key === 'mobilePhone').required, false);
  const fields = searchFieldsForApi(page);
  const form = formForApi(fields, { ...initialValues(fields), mobilePhone: '0922222222', name: '' });
  await executeRequest(page.apis.list, site, { form }, undefined, async (url) => {
    assert.equal(new URL(url).searchParams.get('mobilePhone'), '0922222222');
    return new Response('[]');
  });
  importCapture(app, page.id, listCapture('page=0&name=Beta', [{ id: 2, name: 'Beta' }]), { mode: 'replace' });
  normalizeRoutes(app);
  assert.equal(page.apis.list.queryBindings.some(binding => binding.name === 'mobilePhone'), false);
  assert.equal(searchFieldsForApi(page).some(field => field.key === 'mobilePhone'), false);
  assert.ok(page.searchFields.find(field => field.key === 'mobilePhone')); // configuration retained
  assert.equal(tableColumns(page.columns).visible.some(column => column.key === 'mobilePhone'), false);
});

test('default merge combines captured same-endpoint mutation payloads and infers required fields', async () => {
  const app = createAppConfig(site);
  const page = app.pages[0];
  importCapture(app, page.id, listCapture('page=0'));
  const create = describeRequest({ method: 'POST', url: site + '/api/items', postData: '{"name":"private","active":false,"score":0,"empty":"","nullable":null}' });
  importCapture(app, page.id, create);
  const fields = fieldsForOperation(page, 'create');
  for (const key of ['name', 'active', 'score']) {
    assert.equal(fields.find(field => field.key === key).required, true);
  }
  assert.equal(fields.find(field => field.key === 'empty').required, false);
  assert.equal(fields.find(field => field.key === 'nullable').required, false);
  assert.equal(fields.find(field => field.key === 'name').defaultValue, '');
  assert.equal(JSON.stringify(create).includes('private'), false);
  importCapture(app, page.id, describeRequest({ method: 'PATCH', url: site + '/api/items/1', postData: '{"profile":{"name":"private"}}' }));
  importCapture(app, page.id, describeRequest({ method: 'PATCH', url: site + '/api/items/2', postData: '{"profile":{"phone":"private"}}' }));
  let patchFields = fieldsForOperation(page, 'update');
  assert.ok(patchFields.some(field => field.key === 'profile_name'));
  assert.ok(patchFields.some(field => field.key === 'profile_phone' && field.required));
  importCapture(app, page.id, describeRequest({ method: 'PATCH', url: site + '/api/items/2', postData: '{"profile":{"phone":"private"}}' }), { mode: 'replace' });
  patchFields = fieldsForOperation(page, 'update');
  assert.equal(patchFields.some(field => field.key === 'profile_name'), false);
  assert.ok(page.formFields.some(field => field.key === 'profile_name'));
});

test('preview is limited real captured data, updated on merge and masked for credentials', () => {
  const app = createAppConfig(site);
  const page = app.pages[0];
  const rows = Array.from({ length: 8 }, (_, index) => ({ id: index + 1, employee: 'Employee ' + index, mobilePhone: '0911111111', password: 'secret' }));
  importCapture(app, page.id, listCapture('page=0', rows));
  assert.equal(page.previewRows.length, 5);
  assert.equal(page.previewRows[0].employee, 'Employee 0');
  assert.equal(page.previewRows[0].mobilePhone, '0911111111');
  assert.equal(page.previewRows[0].password, null);
  importCapture(app, page.id, listCapture('page=1', [{ id: 20, employee: 'Current sample' }]));
  assert.deepEqual(page.previewRows, [{ id: 20, employee: 'Current sample' }]);
  importCapture(app, page.id, listCapture('page=2', []));
  assert.deepEqual(page.previewRows, []);
  assert.ok(page.columns.some(column => column.key === 'mobilePhone'));
});

test('merge retains explicitly customized field defaults and required choices', () => {
  const app = createAppConfig(site);
  const page = app.pages[0];
  importCapture(app, page.id, listCapture('page=0&mobilePhone=0911111111'));
  const phone = page.searchFields.find(field => field.key === 'mobilePhone');
  phone.defaultValue = '0900000000';
  phone.defaultSource = 'manual';
  phone.required = false;
  phone.requiredSource = 'manual';
  importCapture(app, page.id, listCapture('page=0&mobilePhone=0922222222'));
  assert.equal(phone.defaultValue, '0900000000');
  assert.equal(phone.required, false);
});
