import test from 'node:test';
import assert from 'node:assert/strict';
import { describeRequest, describeResponse, importCapture, setRowKey } from '../src/capture.js';
import { changedFormValues, createAppConfig, executeRequest, fieldsForOperation, formForApi, fullUpdatePayload, initialValues, operationForMethod, validateApp } from '../src/crud.js';

test('captured metadata omits request values, credentials and response samples', () => {
  const request = describeRequest({
    method: 'POST', url: 'https://example.com/api/list?keyword=private-value&role=a&role=b',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer private-token' },
    postData: '{"filter":{"age":42},"active":true,"roles":["private-role"]}',
  });
  const response = describeResponse({ result: { items: [{ id: 123, profile: { name: 'private-name' } }, { id: 124, email: 'private-email' }] } });
  assert.deepEqual(request.query.map(item => [item.segments[0], item.type]), [['keyword', 'text'], ['role', 'array']]);
  assert.deepEqual(request.body.map(item => [item.segments.join('.'), item.type]), [['filter.age', 'number'], ['active', 'checkbox'], ['roles', 'array']]);
  assert.equal(response.path, 'result.items');
  assert.deepEqual(response.columns.map(item => item.segments.join('.')), ['id', 'profile.name', 'email']);
  const serialized = JSON.stringify({ request, response });
  for (const secret of ['private-value', 'private-token', 'private-role', 'private-name', 'private-email']) assert.equal(serialized.includes(secret), false);
});

test('list import maps query fields, table columns and automatically assigned routes', async () => {
  const app = createAppConfig('https://example.com');
  const page = app.pages[0];
  const capture = { ...describeRequest({ method: 'GET', url: 'https://example.com/api/employees?filter%5Bname%5D=Alice&role=a&role=b' }), response: describeResponse({ data: [{ employeeId: 15, profile: { name: 'Alice' } }] }) };
  assert.equal(importCapture(app, page.id, capture, 'list'), page.id);
  assert.equal(page.path, '/page1');
  assert.equal(page.rowKey, 'employeeId');
  assert.equal(page.apis.list.responsePath, 'data');
  assert.equal(page.columns[1].key, 'profile.name');
  page.searchFields[0].label = '員工姓名';
  const form = formForApi(page.searchFields, { [page.searchFields[0].key]: 'Amy', [page.searchFields[1].key]: 'admin, doctor' });
  await executeRequest(page.apis.list, app.site, { form }, undefined, async (url) => {
    const params = new URL(url).searchParams;
    assert.equal(params.get('filter[name]'), 'Amy');
    assert.deepEqual(params.getAll('role'), ['admin', 'doctor']);
    return new Response('{"data":[]}');
  });
  importCapture(app, page.id, capture);
  assert.equal(page.searchFields[0].label, '員工姓名');
  assert.equal(page.searchFields.length, 2);
  assert.equal(validateApp(app), '');
});

test('update import generates nested JSON templates and replaces dynamic row IDs', async () => {
  const app = createAppConfig('https://example.com');
  const page = app.pages[0];
  importCapture(app, page.id, { ...describeRequest({ method: 'GET', url: 'https://example.com/api/employees' }), response: describeResponse([{ id: 1, profile: { name: 'Alice' } }]) });
  const update = describeRequest({ method: 'PATCH', url: 'https://example.com/api/employees/42', headers: { 'Content-Type': 'application/json' }, postData: '{"profile":{"name":"private"},"active":true,"roles":[1,2]}' });
  importCapture(app, page.id, update);
  assert.equal(page.apis.update.url, '/api/employees/{{row.id}}');
  const row = { id: 9, profile: { name: 'Bob' }, active: false, roles: [3, 4] };
  const form = formForApi(page.formFields, initialValues(page.formFields, row));
  await executeRequest(page.apis.update, app.site, { form, row }, form, async (url, options) => {
    assert.equal(url, 'https://example.com/api/employees/9');
    assert.deepEqual(JSON.parse(options.body), { profile: { name: 'Bob' }, active: false, roles: [3, 4] });
    return new Response(null, { status: 204 });
  });
});

test('form encoded requests are imported with correct transport format', async () => {
  const app = createAppConfig('https://example.com');
  const page = app.pages[0];
  const create = describeRequest({ method: 'POST', url: 'https://example.com/api/employees', headers: { 'content-type': 'application/x-www-form-urlencoded' }, postData: 'name=private&roles=a&roles=b' });
  importCapture(app, page.id, create);
  const form = formForApi(page.formFields, { name: 'Amy', roles: 'admin, nurse' });
  await executeRequest(page.apis.create, app.site, { form }, form, async (_, options) => {
    assert.equal(options.headers.get('content-type'), 'application/x-www-form-urlencoded');
    assert.deepEqual(new URLSearchParams(options.body).getAll('roles'), ['admin', 'nurse']);
    return new Response(null, { status: 204 });
  });
});

test('hidden API fields retain their generated query and request body bindings', async () => {
  const app = createAppConfig('https://example.com');
  const page = app.pages[0];
  importCapture(app, page.id, { ...describeRequest({ method: 'GET', url: 'https://example.com/api/items?term=secret' }), response: describeResponse([{ id: 1, name: 'Alice' }]) });
  page.searchFields[0].hidden = true;
  page.searchFields[0].defaultValue = 'default-search';
  const search = formForApi(page.searchFields, initialValues(page.searchFields));
  await executeRequest(page.apis.list, app.site, { form: search }, undefined, async (url) => {
    assert.equal(new URL(url).searchParams.get('term'), 'default-search');
    return new Response('[]');
  });
  importCapture(app, page.id, describeRequest({ method: 'POST', url: 'https://example.com/api/items', postData: '{"filter":{"name":"secret","active":true}}' }));
  const name = page.formFields.find(field => field.apiSource === 'body:filter.name');
  name.hidden = true;
  name.defaultValue = 'hidden-default';
  const form = formForApi(page.formFields, initialValues(page.formFields));
  await executeRequest(page.apis.create, app.site, { form }, form, async (_, options) => {
    assert.deepEqual(JSON.parse(options.body), { filter: { name: 'hidden-default', active: false } });
    return new Response('{}');
  });
  importCapture(app, page.id, describeRequest({ method: 'DELETE', url: 'https://example.com/api/items/1' }));
  setRowKey(page, 'name');
  assert.equal(page.apis.delete.url, '/api/items/{{row.name}}');
});

test('REST methods determine the operation and preserve distinct PUT and PATCH payloads', async () => {
  const app = createAppConfig('https://example.com');
  const page = app.pages[0];
  assert.deepEqual(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map(operationForMethod), ['list', 'create', 'replace', 'update', 'delete']);
  importCapture(app, page.id, {
    ...describeRequest({ method: 'GET', url: 'https://example.com/api/employees?search=private' }),
    response: describeResponse([{ id: 4, profile: { name: 'Alice', dept: 'admin' }, active: true }]),
  });
  const put = describeRequest({ method: 'PUT', url: 'https://example.com/api/employees/4', postData: '{"id":4,"profile":{"name":"Alice","dept":"admin"},"active":true}' });
  const patch = describeRequest({ method: 'PATCH', url: 'https://example.com/api/employees/4', postData: '{"profile":{"name":"Alice","dept":"admin"},"active":true}' });
  importCapture(app, page.id, put);
  importCapture(app, page.id, patch);
  assert.equal(page.apis.replace.method, 'PUT');
  assert.equal(page.apis.update.method, 'PATCH');
  assert.equal(page.apis.replace.enabled, true);
  assert.equal(page.apis.update.enabled, true);
  const row = { id: 4, profile: { name: 'Alice', dept: 'admin' }, active: true };
  const fields = fieldsForOperation(page, 'update');
  const original = formForApi(fields, initialValues(fields, row));
  const form = { ...original, profile_name: 'Bob' };
  const changed = changedFormValues(original, form);
  assert.deepEqual(changed, { profile_name: 'Bob' });
  await executeRequest(page.apis.update, app.site, { row, form, changedForm: changed }, changed, async (url, options) => {
    assert.equal(url, 'https://example.com/api/employees/4');
    assert.equal(options.method, 'PATCH');
    assert.deepEqual(JSON.parse(options.body), { profile: { name: 'Bob' } });
    return new Response(null, { status: 204 });
  });
  const putFields = fieldsForOperation(page, 'replace');
  const putForm = { ...formForApi(putFields, initialValues(putFields, row)), profile_name: 'Carol' };
  const whole = fullUpdatePayload(row, putFields, putForm);
  await executeRequest(page.apis.replace, app.site, { row, form: putForm }, whole, async (url, options) => {
    assert.equal(options.method, 'PUT');
    assert.deepEqual(JSON.parse(options.body), { id: 4, profile: { name: 'Carol', dept: 'admin' }, active: true });
    return new Response(null, { status: 204 });
  });
  assert.equal(validateApp(app), '');
});
