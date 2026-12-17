import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppConfig, createPage } from '../src/crud.js';
import { describeRequest, describeResponse, importCapture } from '../src/capture.js';
import { rememberFieldLabel, translationTargets } from '../src/field-labels.js';
import { translateFieldName, translatePageFields, requestTranslations, requestCachedTranslations } from '../src/translate.js';
import { translateTexts, translationUrl } from '../server/translator.js';

const site = 'https://example.com';
const request = (path) => describeRequest({ method: 'GET', url: site + path });
const field = (page, key) => [...page.searchFields, ...page.columns, ...page.formFields].find((item) => item.key === key);

test('imported API field names are translated once, remembered across pages and preserve custom labels', async () => {
  const app = createAppConfig(site);
  const page = app.pages[0];
  importCapture(app, page.id, {
    ...request('/staff?mobilePhone=0912345678'),
    response: describeResponse([{ id: 1, mobilePhone: '0912345678', profile: { employeeName: 'Private name' } }], { includePreview: true }),
  });
  const id = field(page, 'id');
  id.label = '員工編號';
  rememberFieldLabel(app, id);
  let sent;
  const count = await translatePageFields(app, page, {}, async (texts) => {
    sent = texts;
    return texts.map((text) => ({ 'mobile Phone': '行動電話', 'employee Name': '員工姓名' })[text]);
  });
  assert.equal(count, 2);
  assert.deepEqual(sent, ['mobile Phone', 'employee Name']);
  assert.equal(field(page, 'mobilePhone').label, '行動電話');
  assert.equal(field(page, 'profile.employeeName').label, '員工姓名');
  assert.equal(id.label, '員工編號');
  assert.equal(page.previewRows[0].profile.employeeName, 'Private name');
  assert.equal(await translatePageFields(app, page, {}, () => assert.fail('cached labels are reused')), 0);

  const phone = field(page, 'mobilePhone');
  phone.label = '手機';
  rememberFieldLabel(app, phone);
  assert.equal(page.columns.find((column) => column.key === 'mobilePhone').label, '手機');
  const next = createPage(app.pages);
  app.pages.push(next);
  importCapture(app, next.id, { ...request('/other'), response: describeResponse([{ id: 2, employee: { mobilePhone: 'private', employeeName: 'private' } }]) });
  assert.equal(field(next, 'employee.mobilePhone').label, '手機');
  assert.equal(field(next, 'employee.employeeName').label, '員工姓名');

  await translatePageFields(app, page, { retranslate: true }, async (texts) => {
    assert.deepEqual(texts, ['employee Name']);
    return ['姓名'];
  });
  assert.equal(field(page, 'profile.employeeName').label, '姓名');
  assert.equal(field(page, 'mobilePhone').label, '手機');
  assert.equal(field(next, 'employee.employeeName').label, '姓名');
});

test('a manual edit made while translation is pending wins', async () => {
  const app = createAppConfig(site);
  const page = app.pages[0];
  importCapture(app, page.id, { ...request('/items'), response: describeResponse([{ itemName: 'secret' }]) });
  let resolve;
  const translation = translatePageFields(app, page, {}, () => new Promise((done) => { resolve = done; }));
  const item = field(page, 'itemName');
  item.label = '自訂名稱';
  rememberFieldLabel(app, item);
  resolve(['項目名稱']);
  assert.equal(await translation, 0);
  assert.equal(item.label, '自訂名稱');
  assert.equal(translationTargets(app, page, { retranslate: true }).length, 0);
});

test('individual retranslation requests only the selected API field and remembers the explicit choice', async () => {
  const app = createAppConfig(site);
  const page = app.pages[0];
  importCapture(app, page.id, {
    ...request('/items'),
    response: describeResponse([{ mobilePhone: 'private', employeeName: 'private' }]),
  });
  const phone = field(page, 'mobilePhone');
  const name = field(page, 'employeeName');
  phone.label = '自訂手機';
  name.label = '自訂姓名';
  rememberFieldLabel(app, phone);
  rememberFieldLabel(app, name);
  const translated = await translateFieldName(app, phone, async (texts) => {
    assert.deepEqual(texts, ['mobile Phone']);
    return ['行動電話'];
  });
  assert.equal(translated, true);
  assert.equal(phone.label, '行動電話');
  assert.equal(name.label, '自訂姓名');
  assert.equal(app.fieldLabels.mobilePhone, '行動電話');
  assert.equal(app.fieldLabels.employeeName, '自訂姓名');

  let resolve;
  const pending = translateFieldName(app, phone, () => new Promise((done) => { resolve = done; }));
  phone.label = '手機';
  rememberFieldLabel(app, phone);
  resolve(['行動電話']);
  assert.equal(await pending, false);
  assert.equal(phone.label, '手機');
});

test('Azure Translator uses v3 regional authentication and only sends the translation strings', async () => {
  const translations = await translateTexts(['Mobile Phone'], {
    AZURE_TRANSLATOR_KEY: 'test-only-key', AZURE_TRANSLATOR_REGION: 'eastasia',
    AZURE_TRANSLATOR_ENDPOINT: 'https://sample.cognitiveservices.azure.com/',
  }, async (url, options) => {
    assert.equal(url.href, 'https://sample.cognitiveservices.azure.com/translator/text/v3.0/translate?api-version=3.0&from=en&to=zh-Hant');
    assert.equal(options.headers['Ocp-Apim-Subscription-Region'], 'eastasia');
    assert.equal(options.headers['Ocp-Apim-Subscription-Key'], 'test-only-key');
    assert.deepEqual(JSON.parse(options.body), [{ Text: 'Mobile Phone' }]);
    return Response.json([{ translations: [{ to: 'zh-Hant', text: '行動電話' }] }]);
  });
  assert.deepEqual(translations, ['行動電話']);
  assert.equal(translationUrl().pathname, '/translate');
  await assert.rejects(translateTexts(['Name'], {}, () => assert.fail('missing key')), /尚未設定/);
  await assert.rejects(translateTexts(['Name'], { AZURE_TRANSLATOR_KEY: 'test-only-key' }, async () =>
    Response.json({ error: { code: 401001, message: 'test-only-key' } }, { status: 401 })), (error) => {
    assert.match(error.message, /HTTP 401/);
    assert.doesNotMatch(error.message, /test-only-key/);
    return true;
  });
});

test('extension calls the local proxy without Azure credentials', async () => {
  const result = await requestTranslations(['Employee Name'], async (url, options) => {
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/api\/translate$/);
    assert.deepEqual(options.headers, { 'Content-Type': 'application/json' });
    assert.deepEqual(JSON.parse(options.body), { texts: ['Employee Name'] });
    return Response.json({ translations: ['員工姓名'] });
  });
  assert.deepEqual(result, ['員工姓名']);
});

test('translation cache reuses results across management systems and only requests missing names', async () => {
  const values = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  } });
  try {
    const previousApp = createAppConfig(site);
    previousApp.fieldTranslations = { mobilePhone: '手機' };
    localStorage.setItem('reset.crud.apps', JSON.stringify([previousApp]));
    const first = await requestCachedTranslations(['mobile Phone', 'employee Name'], {}, async (texts) => {
      assert.deepEqual(texts, ['employee Name']);
      return ['員工姓名'];
    });
    assert.deepEqual(first, ['手機', '員工姓名']);
    const reused = await requestCachedTranslations(['Mobile Phone', 'Employee Name'], {}, () => assert.fail('cached terms must not call Azure'));
    assert.deepEqual(reused, first);
    await requestCachedTranslations(['Mobile Phone'], { refresh: true }, async () => ['行動電話']);
    assert.deepEqual(await requestCachedTranslations(['mobile Phone'], {}, () => assert.fail('updated result must be cached')), ['行動電話']);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  }
});
