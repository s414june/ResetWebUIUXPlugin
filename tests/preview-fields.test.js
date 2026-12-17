import test from 'node:test';
import assert from 'node:assert/strict';
import { changedFormValues, createAppConfig, fieldsForOperation, initialValues, moveFieldById, mutationFormForApi } from '../src/crud.js';
import { describeRequest, importCapture } from '../src/capture.js';

test('field reordering uses stable IDs and preserves hidden fields and their API mappings', () => {
  const fields = [
    { id: 'first', key: 'a', label: '第一欄' },
    { id: 'hidden', key: 'b', hidden: true },
    { id: 'last', key: 'nested.c', label: '第三欄' },
  ];
  const last = fields[2];
  assert.equal(moveFieldById(fields, 'last', 'first'), true);
  assert.deepEqual(fields.map((field) => field.id), ['last', 'first', 'hidden']);
  assert.equal(fields[0], last);
  assert.equal(fields[0].key, 'nested.c');
  assert.equal(moveFieldById(fields, 'missing', 'first'), false);
  assert.equal(moveFieldById(fields, 'first', 'first'), false);
  assert.equal(moveFieldById(fields, 'last', 'hidden'), true);
  assert.deepEqual(fields.map((field) => field.id), ['first', 'hidden', 'last']);
});

test('read-only mutation fields use the configured create default and retain original update values', () => {
  const app = createAppConfig('https://example.com');
  const page = app.pages[0];
  const capture = (method) => describeRequest({ method, url: app.site + '/staff', postData: '{"code":"Example","name":"Name","active":true}' });
  for (const method of ['POST', 'PUT', 'PATCH']) importCapture(app, page.id, capture(method));
  const code = page.formFields.find((field) => field.key === 'code');
  code.readOnly = true;
  code.defaultValue = 'AUTO';
  const active = page.formFields.find((field) => field.key === 'active');
  active.readOnly = true;
  active.defaultValue = false;
  const createFields = fieldsForOperation(page, 'create');
  const create = mutationFormForApi(createFields, { code: 'changed', name: 'New', active: true }, null, {});
  assert.deepEqual(create, { code: 'AUTO', name: 'New', active: false });
  const row = { code: 'ORIGINAL', name: 'Alice', active: true };
  const fields = fieldsForOperation(page, 'replace');
  const original = initialValues(fields, row);
  const form = mutationFormForApi(fields, { code: 'changed', name: 'Bob', active: false }, row, original, { fullUpdate: true });
  assert.deepEqual(form, { code: 'ORIGINAL', name: 'Bob', active: true });
  const patchFields = fieldsForOperation(page, 'update');
  const unchanged = mutationFormForApi(patchFields, original, row, original);
  const changed = mutationFormForApi(patchFields, { code: 'changed', name: 'Bob', active: false }, row, original);
  assert.deepEqual(changedFormValues(unchanged, changed), { name: 'Bob' });
  importCapture(app, page.id, capture('PUT'), { mode: 'merge' });
  assert.equal(page.formFields.find((field) => field.key === 'code').readOnly, true);
});
