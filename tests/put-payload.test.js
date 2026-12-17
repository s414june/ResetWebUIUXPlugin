import test from 'node:test';
import assert from 'node:assert/strict';
import { describeDetailResponse, describeRequest, describeResponse, importCapture } from '../src/capture.js';
import { createAppConfig, executeRequest, fieldsForOperation, initialValues, mutationFormForApi, normalizeRoutes } from '../src/crud.js';

const site = 'https://example.com';
const capture = (method, path, body) => describeRequest({
  method, url: site + path, postData: body === undefined ? undefined : JSON.stringify(body),
});

test('PUT preserves nulls and sends the captured wire types, including IDs and nested fields', async () => {
  const app = createAppConfig(site);
  const page = app.pages[0];
  const row = {
    id: '12', name: 'Alice', mobilePhone: '0920211820', birthday: null, optionalNumber: null,
    active: false, department: { id: 17, name: 'Admin' }, roles: [{ id: 3 }, { id: 4 }],
    attributes: {}, tags: [], amount: 7,
  };
  importCapture(app, page.id, { ...capture('GET', '/employees'), response: describeResponse([row]) });
  importCapture(app, page.id, capture('POST', '/employees', { mobilePhone: 912345678, amount: '20' }));
  importCapture(app, page.id, capture('PUT', '/employees/12', {
    id: 12, name: 'Example', mobilePhone: '0912345678', birthday: null, optionalNumber: 3,
    active: true, department: { id: 17, name: 'Admin' }, roles: [1, 2], attributes: {}, tags: [], amount: 20,
  }));
  const fields = fieldsForOperation(page, 'replace');
  const original = initialValues(fields, row);
  const values = { ...original, name: 'Bob', amount: '9' };
  const form = mutationFormForApi(fields, values, row, original, { fullUpdate: true });
  await executeRequest(page.apis.replace, site, { row, form }, undefined, async (url, options) => {
    assert.equal(url, site + '/employees/12');
    assert.equal(options.method, 'PUT');
    assert.deepEqual(JSON.parse(options.body), {
      id: 12, name: 'Bob', mobilePhone: '0920211820', birthday: null, optionalNumber: null,
      active: false, department: { id: 17, name: 'Admin' }, roles: [3, 4], attributes: {}, tags: [], amount: 9,
    });
    return new Response(null, { status: 204 });
  });
});

test('existing configuration retains raw nulls before a new capture and checks missing required PUT values', () => {
  const fields = [
    { key: 'name', label: '姓名', type: 'text' },
    { key: 'date', label: '生日', type: 'date', defaultValue: '2020-01-01' },
    { key: 'active', label: '啟用', type: 'checkbox' },
    { key: 'department', label: '部門', type: 'text', required: true },
  ];
  const row = { name: 'Alice', date: null, active: null };
  const original = initialValues(fields, row);
  assert.throws(() => mutationFormForApi(fields, original, row, original, { fullUpdate: true }), /完整更新缺少「部門」/);
  assert.deepEqual(mutationFormForApi(fields, { ...original, department: 'admin' }, row, original, { fullUpdate: true }),
    { name: 'Alice', date: null, active: null, department: 'admin' });
});

test('GET single-record detail is automatically imported without replacing the list endpoint', async () => {
  const app = createAppConfig(site);
  const page = app.pages[0];
  importCapture(app, page.id, { ...capture('GET', '/employees?page=0'), response: describeResponse([{ id: 12, name: 'Alice' }]) });
  const record = capture('GET', '/employees/12');
  const detailResponse = describeDetailResponse({ data: { id: 12, name: 'Alice', roles: [{ id: 4 }], department: 17 } }, record);
  assert.equal(detailResponse.path, 'data');
  assert.equal(detailResponse.pathIndex, 2);
  assert.equal(describeDetailResponse({ data: [{ id: 12, name: 'Alice' }] }, record), null);
  importCapture(app, page.id, { ...record, detailResponse });
  assert.equal(page.apis.list.url, '/employees');
  assert.equal(page.apis.detail.url, '/employees/{{row.id}}');
  assert.equal(page.apis.detail.responsePath, 'data');
  await executeRequest(page.apis.detail, site, { row: { id: 29 } }, undefined, async (url) => {
    assert.equal(url, site + '/employees/29');
    return new Response('{"data":{"id":29}}');
  });
  const query = capture('GET', '/employees/detail?id=12&mode=edit');
  importCapture(app, page.id, { ...query, detailResponse: describeDetailResponse({ id: 12, name: 'Alice' }, query) });
  await executeRequest(page.apis.detail, site, { row: { id: 29 } }, undefined, async (url) => {
    const address = new URL(url);
    assert.equal(address.pathname, '/employees/detail');
    assert.equal(address.searchParams.get('id'), '29');
    assert.equal(address.searchParams.get('mode'), 'edit');
    return new Response('{}');
  });
  delete page.apis.detail;
  assert.equal(normalizeRoutes(app).pages[0].apis.detail.enabled, false);
});

test('HTTP 400 includes server validation messages without displaying the entire record', async () => {
  const api = createAppConfig(site, true).pages[0].apis.create;
  await assert.rejects(executeRequest(api, site, { form: {} }, {}, async () => new Response(JSON.stringify({
    message: 'Validation failed',
    errors: [{ field: 'birthday', defaultMessage: 'must be a date' }, { field: 'roles', message: 'invalid value' }],
    rejectedBody: { privateField: 'do-not-display' },
  }), { status: 400 })), (error) => {
    assert.match(error.message, /HTTP 400/);
    assert.match(error.message, /birthday：must be a date/);
    assert.match(error.message, /roles：invalid value/);
    assert.doesNotMatch(error.message, /do-not-display/);
    return true;
  });
});
