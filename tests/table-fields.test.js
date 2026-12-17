import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppConfig, createPage, normalizeRoutes, formForApi, initialValues } from '../src/crud.js';
import { describeRequest, describeResponse, importCapture } from '../src/capture.js';
import { rememberFieldLabel, savedFieldLabel, seedFieldLabels } from '../src/field-labels.js';
import { cellText, detailGroups, formatColumnPath, isPriorityColumn, readColumn, tableColumns } from '../src/table.js';
import { dateForApi, detectDateStyle, gregorianInput, parseRocInput, rocDisplay, rocInput } from '../src/dates.js';

const row = {
  id: 1, name: '王小明', active: true, birthday: '1990-02-14',
  profile: { city: '台北', enabled: false },
  orders: [{ code: 'A1', product: { name: '物品一' }, lines: [{ qty: 2 }] }, { code: 'A2', product: { name: '物品二' } }],
  tags: ['甲', '乙'],
};
const fixture = () => ({ ...describeRequest({ method: 'GET', url: 'https://example.com/api/items' }), response: describeResponse({ items: [row] }) });

test('nested response fields are imported individually with default collapsed details', () => {
  const app = createAppConfig('https://example.com');
  const page = app.pages[0];
  const capture = fixture();
  assert.ok(capture.response.columns.some(field => formatColumnPath(field.segments) === 'orders[].product.name'));
  assert.ok(capture.response.columns.some(field => formatColumnPath(field.segments) === 'orders[].lines[].qty'));
  importCapture(app, page.id, capture);
  const { visible, details } = tableColumns(page.columns, [row]);
  assert.deepEqual(visible.map(column => column.key), ['id', 'name', 'active', 'birthday']);
  assert.ok(details.some(column => column.key === 'profile.city'));
  assert.ok(details.some(column => column.key === 'orders[].product.name'));
  assert.equal(readColumn(row, 'orders[].product.name').join(','), '物品一,物品二');
  assert.equal(cellText(readColumn(row, 'orders[].product.name')), '物品一、物品二');
  const groups = detailGroups(row, details);
  assert.equal(groups.arrays[0].path, 'orders');
  assert.equal(groups.arrays[0].rows.length, 2);
  assert.equal(groups.arrays[0].columns.find(column => column.key === 'product.name').priority, true);
  assert.equal(groups.arrays[0].columns.find(column => column.key === 'lines[].qty').priority, false);
  assert.equal(groups.fields.find(item => item.column.key === 'profile.enabled').value, false);
});

test('priority and visibility remain independent and survive reimport', () => {
  const app = createAppConfig('https://example.com');
  const page = app.pages[0];
  importCapture(app, page.id, fixture());
  const city = page.columns.find(column => column.key === 'profile.city');
  const code = page.columns.find(column => column.key === 'orders[].code');
  city.priority = true;
  code.hidden = true;
  assert.equal(isPriorityColumn(city), true);
  assert.equal(tableColumns(page.columns, [row]).visible.some(column => column.key === 'profile.city'), true);
  assert.equal(tableColumns(page.columns, [row]).details.some(column => column.key === 'orders[].code'), false);
  importCapture(app, page.id, fixture());
  assert.equal(page.columns.find(column => column.key === 'profile.city').priority, true);
  assert.equal(page.columns.find(column => column.key === 'orders[].code').hidden, true);
  importCapture(app, page.id, { ...fixture(), response: describeResponse([{ id: 2, name: '其他' }]) });
  assert.ok(page.columns.some(column => column.key === 'profile.city'));
  assert.ok(page.columns.find(column => column.key === 'orders[].code').hidden);
});

test('saved field labels match across request and response paths and later pages', () => {
  const app = createAppConfig('https://example.com');
  const page = app.pages[0];
  importCapture(app, page.id, fixture());
  const city = page.columns.find(column => column.key === 'profile.city');
  city.label = '居住縣市';
  rememberFieldLabel(app, city);
  const productName = page.columns.find(column => column.key === 'orders[].product.name');
  productName.label = '商品名稱';
  rememberFieldLabel(app, productName);
  importCapture(app, page.id, describeRequest({ method: 'POST', url: 'https://example.com/api/items', postData: '{"profile":{"city":"private"}}' }));
  assert.equal(page.formFields.find(field => field.apiSource === 'body:profile.city').label, '居住縣市');
  const reload = normalizeRoutes(JSON.parse(JSON.stringify(app)));
  const other = createPage(reload.pages);
  reload.pages.push(other);
  importCapture(reload, other.id, fixture());
  assert.equal(other.columns.find(column => column.key === 'orders[].product.name').label, '商品名稱');
  assert.equal(savedFieldLabel(reload, 'orders[0].product.name', 'name'), '商品名稱');
  // A conflicting leaf name must not silently get the wrong meaning.
  reload.fieldLabels['profile.name'] = '員工姓名';
  assert.equal(savedFieldLabel(reload, 'manager.name', 'name'), 'name');
});

test('previously configured labels are included in the memory', () => {
  const app = createAppConfig('https://example.com');
  const page = app.pages[0];
  page.columns.push({ id: 'old', key: 'patient.name', label: '病患姓名' });
  seedFieldLabels(app);
  assert.equal(savedFieldLabel(app, 'patient.name', 'name'), '病患姓名');
});

test('boolean display and ROC date formatting leave API dates Gregorian', () => {
  assert.equal(cellText(true), '是');
  assert.equal(cellText(false), '否');
  assert.equal(cellText('false'), '否');
  assert.equal(cellText('2026-12-17', { rocYear: true }), '115/12/17');
  assert.equal(rocDisplay('2026-12-17T18:30:00Z'), '115/12/17 18:30:00Z');
  assert.equal(rocInput('1990/02/14'), '79/02/14');
  assert.equal(gregorianInput('1990/02/14'), '1990-02-14');
  assert.equal(parseRocInput('115/12/17'), '2026-12-17');
  assert.equal(parseRocInput('113/02/29'), '2024-02-29');
  assert.equal(parseRocInput('115/02/29'), '');
  assert.equal(dateForApi('2026-12-19', '2026-12-17T18:30:00Z'), '2026-12-19T18:30:00Z');
  assert.equal(dateForApi('2026-12-19', '', 'slash'), '2026/12/19');
  assert.equal(dateForApi('2026-12-19', '2026-12-17', 'datetime-utc'), '2026-12-19');
  assert.equal(detectDateStyle('2026-12-17T18:30:00Z'), 'datetime-utc');
});

test('boolean strings receive the same labels while preserving API value types', () => {
  const app = createAppConfig('https://example.com');
  const page = app.pages[0];
  importCapture(app, page.id, describeRequest({ method: 'POST', url: 'https://example.com/api/items', postData: '{"enabled":"false","approved":true}' }));
  assert.equal(page.formFields[0].type, 'checkbox');
  assert.equal(page.formFields[0].booleanStyle, 'string');
  assert.deepEqual(formForApi(page.formFields, initialValues(page.formFields, { enabled: 'true', approved: false })), { enabled: 'true', approved: false });
});

test('bracket-style query fields reuse the same nested response label', () => {
  const app = createAppConfig('https://example.com');
  const page = app.pages[0];
  importCapture(app, page.id, { ...describeRequest({ method: 'GET', url: 'https://example.com/api/items' }), response: describeResponse([{ id: 1, filter: { name: 'example' } }]) });
  const column = page.columns.find(item => item.key === 'filter.name');
  column.label = '名稱條件';
  rememberFieldLabel(app, column);
  importCapture(app, page.id, { ...describeRequest({ method: 'GET', url: 'https://example.com/api/items?filter%5Bname%5D=A' }), response: describeResponse([{ id: 1, filter: { name: 'example' } }]) });
  assert.equal(page.searchFields[0].label, '名稱條件');
});

test('explicit ROC display handles dotted, compact, ROC and timestamp dates without inferring numeric IDs', () => {
  assert.equal(rocDisplay('2026.12.17'), '115/12/17');
  assert.equal(rocDisplay(20261217), '115/12/17');
  assert.equal(rocDisplay('115.12.17'), '115/12/17');
  assert.equal(rocDisplay('1151217'), '115/12/17');
  assert.equal(rocDisplay('民國115年12月17日'), '115/12/17');
  assert.equal(rocDisplay('not a date'), 'not a date');
  assert.equal(dateForApi('2026-12-18', 20261217), 20261218);
  assert.equal(dateForApi('2026-12-18', '115.12.17'), '115.12.18');
  assert.equal(dateForApi('2026-12-18', '1151217'), '1151218');
  assert.equal(parseRocInput('115.12.17'), '2026-12-17');
  assert.equal(detectDateStyle(20261217), '');
  assert.equal(detectDateStyle(20261217, true), 'compact-number');
  const time = new Date(2026, 11, 17, 8, 30, 0).getTime();
  assert.match(rocDisplay(time), /^115\/12\/17 08:30:00$/);
  assert.equal(dateForApi('2026-12-18', time), new Date(2026, 11, 18, 8, 30, 0).getTime());
});

test('date style is retained even when the first response records contain null', () => {
  const response = describeResponse([{ date: null }, { date: '' }, { date: '2026.12.17' }]);
  assert.equal(response.columns[0].dateStyle, 'dot');
  assert.equal(response.columns[0].type, 'date');
  const request = describeRequest({ method: 'GET', url: 'https://example.com/api/items?from=2026.12.17' });
  assert.equal(request.query[0].type, 'date');
  assert.equal(request.query[0].dateStyle, 'dot');
});
