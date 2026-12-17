import { dateForApi, detectDateStyle, gregorianInput } from './dates.js';
import { seedFieldLabels } from './field-labels.js';
export const STORAGE_KEY = 'reset.crud.apps';
export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
export const FIELD_TYPES = [
  ['text', '文字'], ['number', '數字'], ['email', 'Email'], ['date', '日期'],
  ['select', '下拉選單'], ['textarea', '多行文字'], ['checkbox', '核取方塊'], ['checkboxGroup', '多選核取方塊'], ['array', '多筆值（逗號分隔）'], ['json', '結構資料'],
];
export const OPERATIONS = [
  ['list', '查詢列表'], ['detail', '查詢明細'], ['create', '新增'], ['replace', '完整更新'], ['update', '部分更新'], ['delete', '刪除'],
];
export const METHOD_OPERATIONS = { GET: 'list', POST: 'create', PUT: 'replace', PATCH: 'update', DELETE: 'delete' };
export function operationForMethod(method) { return METHOD_OPERATIONS[method]; }
export function operationLabel(method) {
  return OPERATIONS.find(([key]) => key === operationForMethod(method))?.[1] || method;
}
const reserved = new Set(['__proto__', 'constructor', 'prototype']);
const validKey = (value) => /^[A-Za-z_][A-Za-z0-9_-]*$/.test(value) && !reserved.has(value);
const uniqueKey = (prefix, items) => {
  let index = 1;
  while (items.some((item) => item.key === prefix + index)) index++;
  return prefix + index;
};

export function createField(fields = []) {
  const key = uniqueKey('field', fields);
  return { id: crypto.randomUUID(), key, dataPath: '', label: '新欄位', type: 'text', defaultValue: '', required: false, options: '' };
}
export function moveFieldById(fields, fromId, toId) {
  const from = fields.findIndex((field) => field.id === fromId);
  const to = fields.findIndex((field) => field.id === toId);
  if (from < 0 || to < 0 || from === to) return false;
  const [field] = fields.splice(from, 1);
  fields.splice(to, 0, field);
  return true;
}
export function createColumn(columns = []) {
  return { id: crypto.randomUUID(), key: uniqueKey('column', columns), label: '新欄位' };
}
function endpoint(method, url, extra = {}) {
  return { enabled: true, method, url, headers: '{}', body: '', bodyFormat: 'json', credentials: 'include', responsePath: '', autoQuery: false, ...extra };
}
export function createPage(pages = [], sample = false) {
  const index = Math.max(0, ...pages.map((page) => Number(page.path.match(/^\/page(\d+)$/)?.[1] || 0))) + 1;
  const page = {
    id: crypto.randomUUID(), name: '頁面 ' + index, path: '/page' + index, rowKey: 'id',
    searchFields: [], formFields: [], columns: [],
    apis: {
      list: endpoint('GET', '', { enabled: false, autoQuery: true }),
      detail: endpoint('GET', '', { enabled: false }),
      create: endpoint('POST', '', { enabled: false }),
      replace: endpoint('PUT', '', { enabled: false }),
      update: endpoint('PATCH', '', { enabled: false }),
      delete: endpoint('DELETE', '', { enabled: false }),
    },
  };
  if (!sample) return page;
  const department = 'admin|行政部\nnursing|護理部\nmedical|醫療部';
  const status = 'active|在職\ninactive|離職';
  const field = (key, label, type = 'text', extra = {}) => ({ ...createField(), key, label, type, ...extra });
  return {
    ...page, name: '員工資料',
    searchFields: [
      field('keyword', '姓名'),
      field('department', '部門', 'select', { options: department }),
      field('code', '員工編號'),
      field('status', '狀態', 'select', { options: status }),
      field('role', '職稱', 'checkboxGroup', { options: 'admin|行政人員\nnurse|護理人員\ndoctor|醫師\npharmacist|藥師' }),
    ],
    formFields: [
      field('code', '員工編號', 'text', { required: true }),
      field('name', '姓名', 'text', { required: true }),
      field('department', '部門', 'select', { options: department }),
      field('role', '職稱', 'select', { options: 'admin|行政人員\nnurse|護理人員\ndoctor|醫師\npharmacist|藥師' }),
      field('phone', '手機'),
      field('startDate', '到職日期', 'date'),
      field('status', '在職狀態', 'select', { options: status, defaultValue: 'active' }),
    ],
    columns: [['code', '員工編號'], ['name', '姓名'], ['department', '部門'], ['role', '職稱'], ['phone', '手機'], ['startDate', '到職日期'], ['status', '狀態']].map(([key, label]) => ({ ...createColumn(), key, label })),
    apis: {
      list: endpoint('GET', '/api/employees', { autoQuery: true, responsePath: 'items' }),
      detail: endpoint('GET', '', { enabled: false }),
      create: endpoint('POST', '/api/employees'),
      replace: endpoint('PUT', '', { enabled: false }),
      update: endpoint('PATCH', '/api/employees/{{row.id}}'),
      delete: endpoint('DELETE', '/api/employees/{{row.id}}'),
    },
  };
}
export function createAppConfig(site = '', sample = false) {
  return { id: crypto.randomUUID(), name: sample ? '員工管理系統' : (normalizeOrigin(site) ? new URL(site).hostname + ' 管理系統' : '我的管理系統'), site, fieldLabels: {}, pages: [createPage([], sample)] };
}

export function normalizeOrigin(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.origin : '';
  } catch { return ''; }
}
export function normalizeDomain(value) {
  const origin = normalizeOrigin(value);
  return origin ? new URL(origin).hostname.replace(/\.$/, '') : '';
}

export function findAppForSite(apps, site) {
  const domain = normalizeDomain(site);
  return domain ? apps.find((app) => normalizeDomain(app.site) === domain) : undefined;
}

// This runs inside the storage transaction so two tabs cannot create
// separate management systems for the same domain.
export function upsertAppForSite(apps, app) {
  const site = normalizeOrigin(app.site);
  if (!site) throw new Error('請從目標網站建立管理系統。');
  const existingIndex = apps.findIndex((item) => item.id === app.id);
  if (existingIndex >= 0 && normalizeOrigin(apps[existingIndex].site) !== site) {
    throw new Error('目標網站已綁定，請重新開啟管理系統。');
  }
  const domain = normalizeDomain(site);
  if (apps.some((item) => item.id !== app.id && normalizeDomain(item.site) === domain)) {
    throw new Error('此網域已有管理系統，請從該網站重新開啟設計器。');
  }
  const next = [...apps];
  if (existingIndex >= 0) next[existingIndex] = { ...app, site };
  else next.push({ ...app, site });
  return next;
}
export function optionsFor(field) {
  return (field.options || '').split('\n').filter((line) => line.trim()).map((line) => {
    const [value, ...labels] = line.split('|');
    return { value: value.trim(), label: (labels.join('|') || value).trim() };
  });
}
export function readPath(value, path = '') {
  if (!path.trim()) return value;
  return path.trim().replace(/\[(\d+)\]/g, '.$1').replace(/^\./, '').split('.').reduce((current, key) => {
    if (reserved.has(key) || current == null || !Object.hasOwn(Object(current), key)) return undefined;
    return current[key];
  }, value);
}
export function hasFilledValue(value) {
  if (value == null) return false;
  if (typeof value === 'string') return Boolean(value.trim());
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.some(hasFilledValue);
  if (typeof value === 'object') return Object.values(value).some(hasFilledValue);
  return true; // zero and false are actual API values
}

export function listEndpoint(api, site) {
  if (!api?.url) return '';
  try {
    const url = new URL(api.url.replace(/\{\{[^{}]+\}\}/g, 'value'), site || 'https://placeholder.invalid');
    return url.origin + url.pathname;
  } catch { return ''; }
}

// Older imports could retain a visible query field after a shorter API
// capture replaced its binding. Repair those settings on load as well.
export function synchronizeListBindings(page, site) {
  const api = page.apis.list;
  if (!api?.captured || api.method !== 'GET') return;
  const endpoint = listEndpoint(api, site);
  const validKeys = new Set(page.searchFields.filter((field) => field.queryActive !== false
    && (!field.queryEndpoint || field.queryEndpoint === endpoint)).map((field) => field.key));
  const bindings = new Map((api.queryBindings || [])
    .filter((binding) => !/^(form|search)\./.test(binding.expression) || validKeys.has(binding.expression.slice(binding.expression.indexOf('.') + 1)))
    .map((binding) => [binding.name, binding]));
  for (const field of page.searchFields) {
    if (!field.apiSource?.startsWith('query:') || field.queryActive === false || (field.queryEndpoint && field.queryEndpoint !== endpoint)) continue;
    const name = field.apiSource.slice(6);
    bindings.set(name, {
      ...bindings.get(name), name, expression: 'form.' + field.key,
      includeEmpty: field.queryIncludeEmpty ?? bindings.get(name)?.includeEmpty ?? false,
    });
  }
  api.queryBindings = [...bindings.values()];
}

export function searchFieldsForApi(page) {
  const api = page.apis.list;
  if (!api?.captured || api.method !== 'GET') return page.searchFields;
  if (api.autoQuery) return page.searchFields.filter((field) => field.queryActive !== false);
  const expressions = new Set((api.queryBindings || []).map((binding) => binding.expression));
  return page.searchFields.filter((field) => expressions.has('form.' + field.key) || expressions.has('search.' + field.key));
}

export function initialValues(fields, row) {
  return Object.fromEntries(fields.map((field) => {
    const value = row ? readPath(row, field.dataPath || field.key) : undefined;
    const fallback = field.defaultValue ?? '';
    // A null in a returned record is an actual value, not a signal to
    // overwrite the data with a configured create default.
    let current = value === null ? '' : value === undefined ? fallback : value;
    if (Array.isArray(current) && field.wire?.kind === 'array' && field.type === 'array') {
      current = current.map((item) => item && typeof item === 'object' ? item.id ?? item.value ?? item.key ?? item : item);
    }
    let normalized = current;
    if (field.type === 'checkbox') {
      normalized = row && current === '' ? '' : current === true || current === 'true' || current === 1 || current === '1';
    }
    else if (field.type === 'checkboxGroup') normalized = Array.isArray(current) ? current.map(String) : String(current).split(',').filter(Boolean);
    else if (field.type === 'array') normalized = Array.isArray(current) ? [...current] : String(current);
    else if (field.type === 'json') normalized = current && typeof current === 'object' ? JSON.stringify(current, null, 2) : String(current);
    else if (field.type === 'number' && current !== '') normalized = Number(current);
    else if (field.type === 'select' && current !== '') normalized = String(current);
    return [field.key, normalized];
  }));
}
export function formForApi(fields, values) {
  return Object.fromEntries(fields.map((field) => {
    const value = values[field.key];
    if (field.type === 'checkbox' && field.booleanStyle === 'string') return [field.key, value === '' || value == null ? '' : String(Boolean(value))];
    if (field.type === 'array') {
      const items = (Array.isArray(value) ? value.map(String) : String(value || '').split(',')).map((item) => item.trim()).filter(Boolean);
      if (field.itemType === 'number') {
        const numeric = items.map(Number);
        if (numeric.some((item) => !Number.isFinite(item))) throw new Error(field.label + ' 必須填寫數字');
        return [field.key, numeric];
      }
      if (field.itemType === 'boolean') return [field.key, items.map((item) => item === 'true')];
      return [field.key, items];
    }
    if (field.type === 'json') {
      try { return [field.key, value ? JSON.parse(value) : null]; }
      catch { throw new Error(field.label + ' 格式不正確'); }
    }
    return [field.key, value];
  }));
}

export function fieldsForOperation(page, operation) {
  const api = page.apis[operation];
  const fields = !api?.captured || (api.bodyFormat === 'json' && api.body.trim() === '"{{form}}"')
    ? page.formFields
    : page.formFields.filter((field) => {
      const expression = 'form.' + field.key;
      return api.body.includes('{{' + expression + '}}') || (api.queryBindings || []).some((binding) => binding.expression === expression);
    });
  return fields.map((field) => {
    const wire = field.wireByOperation?.[operation];
    const autoType = wire?.type && wire.kind !== 'null' && field.typeSource !== 'manual'
      && field.type === field.capturedType && !['select', 'checkboxGroup', 'textarea', 'email'].includes(field.type);
    return {
      ...field,
      ...(autoType ? { type: wire.type, itemType: wire.itemType, booleanStyle: wire.booleanStyle, dateStyle: wire.dateStyle || field.dateStyle } : {}),
      required: field.requiredSource !== 'manual' && Object.hasOwn(field.requiredByOperation || {}, operation)
        ? field.requiredByOperation[operation] : field.required,
      wire,
    };
  });
}

function wireKind(value) {
  return value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
}

function scalarForWire(value, kind, label) {
  if (value == null) return value;
  if (kind === 'number') {
    if (value === '') return null;
    const number = Number(value);
    if (!Number.isFinite(number) || typeof value === 'object') throw new Error('「' + label + '」的 API 欄位需要數字');
    return number;
  }
  if (kind === 'boolean') {
    if (value === '') return null;
    if ([true, 'true', 1, '1'].includes(value)) return true;
    if ([false, 'false', 0, '0'].includes(value)) return false;
    throw new Error('「' + label + '」的 API 欄位需要是／否');
  }
  if (kind === 'string') {
    if (typeof value === 'object') throw new Error('「' + label + '」的 API 欄位需要文字，請確認修改時的資料對應');
    return String(value);
  }
  return value;
}

function valueForWire(field, value, original) {
  const kind = field.wire?.kind && field.wire.kind !== 'null'
    ? field.wire.kind
    : original != null && original !== undefined ? wireKind(original) : null;
  if (value === null) return null;
  if (value === '' || value === undefined) {
    if (field.wire?.nullable || field.wire?.kind === 'null' || original === null) return null;
    if (kind === 'array') return [];
    if (kind === 'object') return {};
    if (kind === 'number' || kind === 'boolean') return null;
    return value ?? '';
  }

  const style = (field.type === 'date' || field.rocYear) && field.wire?.dateStyle;
  const date = style && gregorianInput(value);
  if (date && detectDateStyle(value, true) !== style) value = dateForApi(date, undefined, style);

  if (kind === 'array') {
    if (!Array.isArray(value)) throw new Error('「' + field.label + '」的 API 欄位需要陣列');
    const type = field.wire?.itemType;
    if (!['number', 'string', 'boolean'].includes(type)) return value;
    return value.map((item) => {
      // A list response sometimes contains objects while the edit payload
      // expects their IDs. Use an explicit id/value/key, never its label.
      if (item && typeof item === 'object') {
        const id = item.id ?? item.value ?? item.key;
        if (id == null) throw new Error('「' + field.label + '」缺少 API 需要的資料識別值');
        return scalarForWire(id, type, field.label);
      }
      return scalarForWire(item, type, field.label);
    });
  }
  if (kind === 'object' && (!value || typeof value !== 'object' || Array.isArray(value))) {
    throw new Error('「' + field.label + '」的 API 欄位需要物件');
  }
  return scalarForWire(value, kind, field.label);
}

// Keep unchanged values from the real record rather than serializing the
// display controls (which necessarily use strings/empty inputs).
export function mutationFormForApi(fields, values, row, originalValues, { fullUpdate = false } = {}) {
  const result = {};
  for (const field of fields) {
    const key = field.key;
    const raw = row ? readPath(row, field.dataPath || field.key) : undefined;
    const changed = !row || (!field.readOnly && JSON.stringify(values[key]) !== JSON.stringify(originalValues?.[key]));
    if (fullUpdate && raw === undefined && !changed && field.required && !hasFilledValue(field.defaultValue)) {
      throw new Error('完整更新缺少「' + field.label + '」的原始資料，請填寫此欄位或匯入原網站的明細 GET API。');
    }
    const submitted = field.readOnly ? initialValues([field], row) : values;
    const value = !changed && raw !== undefined ? raw : formForApi([field], submitted)[key];
    result[key] = valueForWire(field, value, raw);
  }
  return result;
}

export function changedFormValues(original, current) {
  return Object.fromEntries(Object.entries(current).filter(([key, value]) => JSON.stringify(original[key]) !== JSON.stringify(value)));
}

export function fullUpdatePayload(row, fields, form) {
  const original = JSON.parse(JSON.stringify(row || {}));
  for (const field of fields) {
    const path = (field.dataPath || field.key).replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
    if (!path.length || path.some((key) => reserved.has(key))) continue;
    let target = original;
    for (const key of path.slice(0, -1)) {
      if (!target[key] || typeof target[key] !== 'object') target[key] = {};
      target = target[key];
    }
    target[path.at(-1)] = form[field.key];
  }
  return original;
}

export function normalizeRoutes(app) {
  const used = new Set();
  let next = 1;
  for (const page of app.pages) {
    if (/^\/page[1-9][0-9]*$/.test(page.path) && !used.has(page.path)) {
      used.add(page.path);
    } else {
      while (used.has('/page' + next) || app.pages.some((item) => item.path === '/page' + next)) next++;
      page.path = '/page' + next++;
      used.add(page.path);
    }
    delete page.description;
    page.apis.detail ||= endpoint('GET', '', { enabled: false });
    for (const field of [...page.searchFields, ...page.formFields]) delete field.placeholder;
    if (!page.apis.replace) {
      if (page.apis.update?.method === 'PUT') {
        page.apis.replace = page.apis.update;
        page.apis.update = endpoint('PATCH', '', { enabled: false });
      } else page.apis.replace = endpoint('PUT', '', { enabled: false });
    }
    for (const api of Object.values(page.apis)) api.bodyFormat ||= 'json';
    synchronizeListBindings(page, app.site);
  }
  seedFieldLabels(app);
  return app;
}
const token = /\{\{\s*([^{}]+?)\s*\}\}/g;
function variable(context, path) {
  const value = readPath(context, path);
  if (value === undefined) throw new Error(`找不到變數 {{${path}}}`);
  return value;
}
export function interpolate(value, context, encode = false) {
  return value.replace(token, (_, path) => {
    const result = variable(context, path);
    const rendered = result == null ? '' : typeof result === 'object' ? JSON.stringify(result) : String(result);
    return encode ? encodeURIComponent(rendered) : rendered;
  });
}
function mapTemplate(value, context) {
  if (typeof value === 'string') {
    const exact = value.match(/^\{\{\s*([^{}]+?)\s*\}\}$/);
    if (!exact) return interpolate(value, context);
    const result = variable(context, exact[1]);
    const kind = context.bodyRowKinds?.[exact[1]];
    return kind ? scalarForWire(result, kind, exact[1]) : result;
  }
  if (Array.isArray(value)) return value.map((item) => mapTemplate(item, context));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapTemplate(item, context)]));
  return value;
}
// Keep the original form available for URL and authentication headers while
// omitting unchanged form-bound values from PATCH request bodies.
const omitted = Symbol('unchanged');
function mapPatchTemplate(value, context) {
  if (typeof value === 'string') {
    const paths = [...value.matchAll(token)].map((match) => match[1]);
    if (paths.includes('form')) return mapTemplate(value, { ...context, form: context.changedForm });
    const formKeys = paths.filter((path) => path.startsWith('form.')).map((path) => path.slice(5).split('.')[0]);
    if (formKeys.length && !formKeys.some((key) => Object.hasOwn(context.changedForm, key))) return omitted;
    return mapTemplate(value, context);
  }
  if (Array.isArray(value)) {
    const result = value.map((item) => mapPatchTemplate(item, context)).filter((item) => item !== omitted);
    return result.length || !value.length ? result : omitted;
  }
  if (value && typeof value === 'object') {
    const result = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapPatchTemplate(item, context)]).filter(([, item]) => item !== omitted));
    return Object.keys(result).length || !Object.keys(value).length ? result : omitted;
  }
  return value;
}

function parseJson(source, label) {
  try { return JSON.parse(source.trim() || '{}'); }
  catch { throw new Error(`${label} 必須是有效的 JSON`); }
}
function requestUrl(value, origin, context) {
  const resolved = new URL(interpolate(value, context, true), origin);
  if (!['http:', 'https:'].includes(resolved.protocol) || resolved.username || resolved.password) throw new Error('API URL 必須是 HTTP 或 HTTPS，且不可包含帳號密碼');
  return resolved;
}
export function validateApp(app, { requireSite = true } = {}) {
  if (!app.name.trim()) return '請輸入管理系統名稱';
  if (requireSite && !normalizeOrigin(app.site)) return '請輸入有效的目標網站網址';
  if (!app.pages.length) return '請至少加入一個 CRUD 頁面';
  const routes = new Set();
  for (const page of app.pages) {
    if (!page.name.trim()) return '頁面名稱不可空白';
    if (!/^\/page[1-9][0-9]*$/.test(page.path) || routes.has(page.path)) return `頁面路由無效或重複：${page.path}`;
    routes.add(page.path.toLowerCase());
    if (!page.rowKey.trim()) return `${page.name}：請設定資料列識別欄位`;
    if (page.columns.some((item) => !item.key.trim() || !item.label.trim())) return `${page.name}：請設定表格欄位`;
    for (const fields of [page.searchFields, page.formFields]) {
      const seen = new Set();
      for (const field of fields) {
        if (!field.label.trim() || !validKey(field.key) || seen.has(field.key)) return `${page.name}：欄位名稱或識別碼無效、重複`;
        seen.add(field.key);
        if (!field.hidden && !field.detectOptions && ['select', 'checkboxGroup'].includes(field.type) && !optionsFor(field).length) return `請替「${field.label}」設定選項`;
      }
    }
    for (const [operation, label] of OPERATIONS) {
      const api = page.apis[operation];
      if (!api?.enabled) continue;
      if (!api.url.trim()) return `${page.name}：請設定${label} API URL`;
      try {
        requestUrl(api.url.replace(token, 'value'), normalizeOrigin(app.site) || 'https://example.com', {});
        if (!METHODS.includes(api.method)) throw new Error('HTTP Method 不受支援');
        const headers = parseJson(api.headers, 'Headers');
        if (!headers || typeof headers !== 'object' || Array.isArray(headers)) throw new Error('Headers 必須是 JSON 物件');
        if (api.method !== 'GET' && api.body.trim()) parseJson(api.body, 'Body');
      } catch (error) { return `${page.name} ${label}：${error.message}`; }
    }
  }
  return '';
}

export function apiErrorDetails(data) {
  const messages = [];
  const add = (value, field = '') => {
    if (typeof value === 'string' && value.trim()) {
      const text = (field ? field + '：' : '') + value.trim().slice(0, 500);
      if (!messages.includes(text) && messages.length < 12) messages.push(text);
    } else if (Array.isArray(value)) {
      for (const item of value) add(item, field);
    } else if (value && typeof value === 'object') {
      const name = value.field || value.fieldName || value.property || value.propertyPath || field;
      const message = value.defaultMessage || value.message || value.reason || value.detail || value.errorMessage;
      if (message) add(message, name);
      else for (const [key, item] of Object.entries(value)) {
        if (typeof item === 'string' || Array.isArray(item) || (item && typeof item === 'object')) add(item, field || key);
      }
    }
  };
  if (typeof data === 'string') {
    if (!/^\s*</.test(data)) add(data);
  } else if (data && typeof data === 'object') {
    for (const key of ['message', 'detail', 'errorMessage', 'description', 'title', 'error']) add(data[key]);
    for (const key of ['errors', 'fieldErrors', 'validationErrors', 'violations', 'details']) add(data[key]);
  }
  return messages.join('\n');
}

export async function executeRequest(api, origin, context, autoBody, fetcher = fetch, signal) {
  const url = requestUrl(api.url, origin, context);
  for (const binding of api.queryBindings || []) {
    if (api.method === 'PATCH' && context.changedForm && binding.expression.startsWith('form.') && !Object.hasOwn(context.changedForm, binding.expression.slice(5).split('.')[0])) continue;
    const value = variable(context, binding.expression);
    // A captured form field owns its query parameter; replace any value
    // already embedded in the URL instead of sending a stale duplicate.
    url.searchParams.delete(binding.name);
    if (value === '' || value == null || (Array.isArray(value) && !value.length)) {
      if (binding.includeEmpty) url.searchParams.append(binding.name, '');
      continue;
    }
    for (const item of Array.isArray(value) ? value : [value]) url.searchParams.append(binding.name, String(item));
  }
  if (api.autoQuery && api.method === 'GET') {
    for (const [key, value] of Object.entries(context.form || {})) {
      if (url.searchParams.has(key) || value === '' || value == null) continue;
      for (const item of Array.isArray(value) ? value : [value]) url.searchParams.append(key, String(item));
    }
  }
  const headers = new Headers(api.runtimeHeaders || {});
  const configured = new Headers(mapTemplate(parseJson(api.headers, 'Headers'), context));
  configured.forEach((value, name) => headers.set(name, value));
  const init = { method: api.method, credentials: api.credentials || 'include', headers, signal };
  if (api.method !== 'GET' && !api.unsupportedBody && (api.body.trim() || (!api.omitBody && autoBody !== undefined))) {
    let body = autoBody;
    if (api.body.trim()) {
      const template = parseJson(api.body, 'Body');
      const bodyContext = { ...context, bodyRowKinds: api.bodyRowKinds };
      body = api.method === 'PATCH' && context.changedForm ? mapPatchTemplate(template, bodyContext) : mapTemplate(template, bodyContext);
      if (body === omitted) body = {};
    }
    if (api.bodyFormat === 'form') {
      const data = new URLSearchParams();
      for (const [key, value] of Object.entries(body || {})) {
        for (const item of Array.isArray(value) ? value : [value]) data.append(key, String(item ?? ''));
      }
      if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/x-www-form-urlencoded');
      init.body = data.toString();
    } else {
      if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
      init.body = JSON.stringify(body);
    }
  }
  if (api.unsupportedBody) throw new Error('此 API 的原始請求格式尚未支援，請在進階設定改用 JSON 或表單格式。');
  let response;
  let raw;
  try {
    response = await fetcher(url.href, init);
    raw = await response.text();
  } catch (error) {
    if (error.name === 'AbortError' || error.name === 'TimeoutError') throw error;
    if (!(error instanceof TypeError)) throw error;
    const failure = new Error(`API 無法連線（${api.method} ${url.origin}${url.pathname}）。可能是跨網域限制、登入憑證、網路或 HTTPS 憑證問題。`);
    failure.code = 'NETWORK_FAILED';
    throw failure;
  }
  let data = raw;
  try { data = raw ? JSON.parse(raw) : null; } catch { /* 保留文字回應 */ }
  if (!response.ok) {
    const hint = [401, 403].includes(response.status) ? '。請確認原網站仍登入，並重新偵測匯入 API 以更新認證。' : '';
    const details = apiErrorDetails(data);
    throw new Error(`HTTP ${response.status}${response.statusText ? ' · ' + response.statusText : ''}${hint}${details ? '\n' + details : ''}`);
  }
  return { status: response.status, data };
}
export function extractRows(api, result) {
  const rows = readPath(result.data, api.responsePath);
  if (!Array.isArray(rows) || rows.some((row) => !row || typeof row !== 'object' || Array.isArray(row))) {
    throw new Error('找不到物件陣列，請確認列表 API 的回應資料路徑');
  }
  return rows;
}

export async function getApps() {
  if (globalThis.chrome?.storage?.local) {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    return (result[STORAGE_KEY] || []).map(normalizeRoutes);
  }
  return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]').map(normalizeRoutes);
}
async function storeApps(apps) {
  if (globalThis.chrome?.storage?.local) await chrome.storage.local.set({ [STORAGE_KEY]: apps });
  else localStorage.setItem(STORAGE_KEY, JSON.stringify(apps));
}
export async function updateApps(update) {
  const transaction = async () => {
    const apps = update(await getApps());
    await storeApps(apps);
    return apps;
  };
  return navigator.locks ? navigator.locks.request(STORAGE_KEY, transaction) : transaction();
}
