import test from 'node:test';
import assert from 'node:assert/strict';
import { captureDetail, describeRequest, describeResponse, importCapture, mergeObservedFields } from '../src/capture.js';
import { createAppConfig, optionsFor, validateApp } from '../src/crud.js';

const site = 'https://example.com';
const get = (role, rows = []) => ({
  ...describeRequest({ method: 'GET', url: site + '/staff?role=' + encodeURIComponent(role) }, undefined, { includeDetails: true }),
  response: describeResponse(rows, { includeValues: true, includePreview: true }),
});
const post = (payload) => describeRequest({ method: 'POST', url: site + '/staff', postData: JSON.stringify(payload) }, undefined, { includeDetails: true });

test('merge gathers only opted-in select and checkbox group values and preserves custom option labels', () => {
  const app = createAppConfig(site);
  const page = app.pages[0];
  importCapture(app, page.id, get('a', [{ id: 1, role: 'a' }]));
  const role = page.searchFields[0];
  role.type = 'select';
  role.typeSource = 'manual';
  role.detectOptions = true;
  role.options = 'a|行政人員';
  const second = get('b', [{ id: 2, role: 'c' }]);
  const third = get('d', [{ id: 3, role: 'e' }]);
  third.query = mergeObservedFields(second.query, third.query);
  third.response.columns = mergeObservedFields(second.response.columns, third.response.columns);
  importCapture(app, page.id, third, { mode: 'merge' });
  assert.deepEqual(optionsFor(role), [
    { value: 'a', label: '行政人員' }, { value: 'b', label: 'b' }, { value: 'd', label: 'd' },
    { value: 'c', label: 'c' }, { value: 'e', label: 'e' },
  ]);
  assert.equal(role.defaultValue, 'd');
  importCapture(app, page.id, get('f', [{ id: 4, role: 'g' }]), { mode: 'replace' });
  assert.equal(optionsFor(role).some(({ value }) => ['f', 'g'].includes(value)), false);

  importCapture(app, page.id, post({ statuses: [1], name: 'Alpha', flags: [false] }));
  const statuses = page.formFields.find((field) => field.key === 'statuses');
  statuses.type = 'checkboxGroup';
  statuses.typeSource = 'manual';
  statuses.detectOptions = true;
  statuses.options = '1|啟用';
  const flags = page.formFields.find((field) => field.key === 'flags');
  flags.type = 'checkboxGroup';
  flags.typeSource = 'manual';
  flags.detectOptions = true;
  assert.equal(validateApp(app), '');
  importCapture(app, page.id, post({ statuses: [1, 2, 3], name: 'Beta', flags: [true, false] }));
  assert.equal(statuses.options, '1|啟用\n2|2\n3|3');
  assert.equal(flags.options, 'true|true\nfalse|false');
  assert.equal(page.formFields.find((field) => field.key === 'name').options, '');
});

test('capture details preserve actual request and response data while masking credential values', () => {
  const request = describeRequest({
    method: 'PUT', url: site + '/staff/1?filter=a&filter=b&token=secret-token',
    headers: { Authorization: 'Bearer secret-header', 'Content-Type': 'application/json' },
    postData: '{"status":"active","profile":{"password":"secret-password","role":3}}',
  }, undefined, { includeDetails: true });
  assert.deepEqual(JSON.parse(request.requestDetail.query.text), { filter: ['a', 'b'], token: '••••••' });
  assert.deepEqual(JSON.parse(request.requestDetail.body.text), { status: 'active', profile: { password: '••••••', role: 3 } });
  const password = request.body.find((field) => field.segments.join('.') === 'profile.password');
  assert.equal(password.observedValues, undefined);
  assert.doesNotMatch(JSON.stringify(request), /secret-token|secret-header|secret-password/);
  const response = captureDetail({ data: [{ name: 'Fixture', accessToken: 'private-token' }] });
  assert.deepEqual(JSON.parse(response.text), { data: [{ name: 'Fixture', accessToken: '••••••' }] });
  assert.equal(captureDetail({ long: 'x'.repeat(5000) }).truncated, true);
  assert.equal(captureDetail({ data: [1, 2, 3] }, 5).truncated, true);
});

test('next detection includes the preceding captured query default even after a browser session is reset', () => {
  const app = createAppConfig(site);
  const page = app.pages[0];
  importCapture(app, page.id, get('old'));
  const field = page.searchFields[0];
  field.type = 'select';
  field.detectOptions = true;
  assert.equal(field.options, '');
  importCapture(app, page.id, get('new'), { mode: 'merge' });
  assert.equal(field.options, 'old|old\nnew|new');
  assert.equal(field.defaultValue, 'new');
});
