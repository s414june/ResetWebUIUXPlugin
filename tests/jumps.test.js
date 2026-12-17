import test from 'node:test';
import assert from 'node:assert/strict';
import { describeDetailResponse, describeRequest, describeResponse, importCapture, setRowKey } from '../src/capture.js';
import { createAppConfig, createPage, executeRequest, searchFieldsForApi } from '../src/crud.js';
import { detailJumpRecord, detailJumpRequest, jumpChoices, jumpSearchValues, jumpTargets } from '../src/jumps.js';

const site = 'https://example.com';
const captureGet = (path, rows) => ({ ...describeRequest({ method: 'GET', url: site + path }), response: describeResponse(rows) });

test('multiple jump actions can use a hidden source identifier and map it into the destination GET query', async () => {
  const app = createAppConfig(site);
  const source = app.pages[0];
  importCapture(app, source.id, captureGet('/appointments', [{ id: 1, patientNo: '00012', patientId: 42 }]));
  const patients = createPage(app.pages);
  app.pages.push(patients);
  importCapture(app, patients.id, captureGet('/patients?patientNo=sample&page=0', [{ id: 42, patientNo: '00012' }]));
  const target = jumpTargets(patients).find((item) => item.label.includes('patientNo'));
  const column = source.columns.find((item) => item.key === 'patientNo');
  column.hidden = true;
  column.jumpLinks = [
    { id: 'one', label: '編輯病人資料', targetPageId: patients.id, target: target.value },
    { id: 'two', label: '查詢病人資料', targetPageId: patients.id, target: target.value },
    { id: 'invalid', targetPageId: 'deleted', target: target.value },
  ];
  const choices = jumpChoices(source.columns, { patientNo: '00012' }, app.pages);
  assert.deepEqual(choices.map((item) => item.label), ['編輯病人資料', '查詢病人資料']);
  assert.deepEqual(jumpChoices(source.columns, { patientNo: '' }, app.pages), []);
  const fields = searchFieldsForApi(patients);
  const form = jumpSearchValues(patients, fields, choices[0]);
  assert.equal(form.patientNo, '00012');
  assert.equal(form.page, '0');
  await executeRequest(patients.apis.list, site, { form, search: form }, undefined, async (url) => {
    assert.equal(new URL(url).searchParams.get('patientNo'), '00012');
    assert.equal(new URL(url).searchParams.get('page'), '0');
    return Response.json([]);
  });
});

test('a detail GET captured by NO maps that identifier even when the CRUD row key is a separate ID', async () => {
  const app = createAppConfig(site);
  const page = app.pages[0];
  const request = describeRequest({ method: 'GET', url: site + '/patients/detail?patientNo=P001' });
  const detailResponse = describeDetailResponse({ data: { id: 29, patientNo: 'P001', name: 'Sample' } }, request);
  assert.equal(detailResponse.identifierPath, 'patientNo');
  importCapture(app, page.id, { ...request, detailResponse });
  assert.equal(page.rowKey, 'id');
  assert.equal(page.columns.some((column) => column.key === 'patientNo'), true);
  assert.deepEqual(page.apis.detail.queryBindings, [{ name: 'patientNo', expression: 'row.patientNo' }]);
  const target = jumpTargets(page)[0];
  assert.equal(target.value, 'detail:patientNo');
  const jump = detailJumpRequest(page, { target: target.value, value: 'P002' });
  assert.deepEqual(jump.row, { patientNo: 'P002' });
  const result = await executeRequest(page.apis.detail, site, { row: jump.row }, undefined, async (url) => {
    assert.equal(new URL(url).searchParams.get('patientNo'), 'P002');
    return Response.json({ data: { id: 30, patientNo: 'P002', name: 'Patient' } });
  });
  assert.equal(detailJumpRecord(page.apis.detail, result, jump).id, 30);
  assert.throws(() => detailJumpRecord(page.apis.detail, { data: { data: { id: 30, patientNo: 'WRONG' } } }, jump), /識別值不符/);
  setRowKey(page, 'patientNo');
  assert.equal(page.apis.detail.queryBindings[0].expression, 'row.patientNo');
});

test('a nested detail identifier is reconstructed safely for a jump and preserved in the API response', () => {
  const app = createAppConfig(site);
  const page = app.pages[0];
  page.rowKey = 'profile.id';
  Object.assign(page.apis.detail, { enabled: true, url: '/detail/{{row.profile.id}}', responsePath: 'data' });
  const jump = detailJumpRequest(page, { target: 'detail', value: 0 });
  assert.deepEqual(jump.row, { profile: { id: 0 } });
  const result = detailJumpRecord(page.apis.detail, { data: { data: { profile: { name: 'Name' } } } }, jump);
  assert.deepEqual(result, { profile: { name: 'Name', id: 0 } });
});
