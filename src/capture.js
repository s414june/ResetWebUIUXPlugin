import { detectDateStyle } from './dates.js';
import { applySavedFieldLabel, canonicalFieldPath, fieldSourcePath, seedFieldLabels } from './field-labels.js';
import { canIdentifyRow, formatColumnPath } from './table.js';
import { createColumn, createField, createPage, hasFilledValue, listEndpoint, normalizeOrigin, operationForMethod, operationLabel, optionsFor, synchronizeListBindings } from './crud.js';

const blocked = new Set(['__proto__', 'prototype', 'constructor']);
const MAX_FIELDS = 100;
const MAX_DEPTH = 7;
const MAX_OBSERVED_VALUES = 100;
const safeEntries = (value) => Object.entries(value || {}).filter(([key]) => !blocked.has(key));
const identifierName = (key) => /^(id|uuid|key|code|no)$/i.test(key) || /(?:Id|ID|_id|No|NO|_no)$/.test(key);

function optionValues(value) {
  const items = Array.isArray(value) ? value : [value];
  return [...new Set(items.filter((item) => ['string', 'number', 'boolean'].includes(typeof item)
    && String(item).trim() && String(item).length <= 256 && !/[|\r\n]/.test(String(item)))
    .map((item) => String(item).trim()))].slice(0, MAX_OBSERVED_VALUES);
}
function observation(value, segments, includeValues) {
  if (!includeValues || segments.some(privateQueryParameter)) return {};
  return { observedValues: optionValues(value) };
}
function combineObservations(previous, current) {
  if (!previous?.observedValues && !current?.observedValues) return {};
  return { observedValues: [...new Set([...(previous?.observedValues || []), ...(current?.observedValues || [])])].slice(-MAX_OBSERVED_VALUES) };
}

function wireKind(value) {
  return value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
}

function fieldType(value) {
  if (typeof value === 'boolean' || value === 'true' || value === 'false') return 'checkbox';
  if (typeof value === 'number') return 'number';
  if (Array.isArray(value)) return value.every((item) => item == null || typeof item !== 'object') ? 'array' : 'json';
  if (value && typeof value === 'object') return 'json';
  if (detectDateStyle(value)) return 'date';
  return 'text';
}

export function describeFields(value, { includeValues = false } = {}) {
  const fields = [];
  function walk(current, segments) {
    if (fields.length >= MAX_FIELDS || segments.length > MAX_DEPTH) return;
    if (current && typeof current === 'object' && !Array.isArray(current) && safeEntries(current).length) {
      for (const [key, child] of safeEntries(current)) walk(child, [...segments, key]);
      return;
    }
    if (segments.length) {
      const type = fieldType(current);
      fields.push({ segments, type, wireKind: wireKind(current), filled: hasFilledValue(current), booleanStyle: type === 'checkbox' && typeof current === 'string' ? 'string' : undefined, dateStyle: detectDateStyle(current, true) || undefined, itemType: type === 'array' ? (typeof current.find((item) => item != null) || 'string') : undefined, ...observation(current, segments, includeValues) });
    }
  }
  walk(value, []);
  return fields;
}

// Unlike request payloads, nested response arrays are display-only schema.
// Use [] to represent each record in a nested array, without saving samples.
export function describeResponseFields(value, { includeValues = false } = {}) {
  const fields = new Map();
  function walk(current, segments) {
    if (fields.size >= MAX_FIELDS || segments.length > MAX_DEPTH) return;
    if (Array.isArray(current) && current.some((entry) => entry && typeof entry === 'object' && !Array.isArray(entry))) {
      for (const entry of current.slice(0, 100)) {
        if (entry && typeof entry === 'object') walk(entry, [...segments, '[]']);
      }
      return;
    }
    if (current && typeof current === 'object' && !Array.isArray(current) && safeEntries(current).length) {
      for (const [key, child] of safeEntries(current)) walk(child, [...segments, key]);
      return;
    }
    if (segments.length) {
      const key = formatColumnPath(segments);
      const descriptor = { segments, type: fieldType(current), dateStyle: detectDateStyle(current, true) || undefined, ...observation(current, segments, includeValues) };
      const previous = fields.get(key);
      fields.set(key, { ...(!previous || (!previous.dateStyle && descriptor.dateStyle) ? descriptor : previous), ...combineObservations(previous, descriptor) });
    }
  }
  walk(value, []);
  return [...fields.values()];
}

const MAX_PREVIEW_ROWS = 5;
const MAX_PREVIEW_BYTES = 100_000;

function previewValue(value, depth = 0) {
  if (depth > MAX_DEPTH) return null;
  if (Array.isArray(value)) return value.slice(0, 30).map((item) => previewValue(item, depth + 1));
  if (value && typeof value === 'object') {
    return Object.fromEntries(safeEntries(value).map(([key, item]) => [
      key, privateQueryParameter(key) ? null : previewValue(item, depth + 1),
    ]));
  }
  return typeof value === 'string' && value.length > 4096 ? value.slice(0, 4096) + '…' : value;
}
function previewRows(rows) {
  const samples = [];
  let size = 0;
  for (const row of rows.slice(0, MAX_PREVIEW_ROWS)) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const sample = previewValue(row);
    const bytes = new TextEncoder().encode(JSON.stringify(sample)).length;
    if (size + bytes > MAX_PREVIEW_BYTES) break;
    samples.push(sample);
    size += bytes;
  }
  return samples;
}

export function describeResponse(value, { includePreview = false, includeValues = false } = {}) {
  const candidates = [];
  function find(current, path) {
    if (path.length > MAX_DEPTH || !current || typeof current !== 'object') return;
    if (Array.isArray(current)) {
      if (!current.length || current.some((row) => row && typeof row === 'object' && !Array.isArray(row))) {
        const fields = new Map();
        for (const row of current.slice(0, 100)) {
          if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
          for (const field of describeResponseFields(row, { includeValues })) {
            const key = formatColumnPath(field.segments);
            const previous = fields.get(key);
            if (previous || fields.size < MAX_FIELDS) {
              fields.set(key, { ...(!previous || (!previous.dateStyle && field.dateStyle) ? field : previous), ...combineObservations(previous, field) });
            }
          }
        }
        // If some records had an empty/null array and others had nested
        // records, keep the more detailed schema rather than both forms.
        for (const key of fields.keys()) {
          if ([...fields.keys()].some((other) => other.startsWith(key + '[]') || other.startsWith(key + '.'))) fields.delete(key);
        }
        candidates.push({ path: path.join('.'), columns: [...fields.values()], rows: current });
      }
      return;
    }
    for (const [key, child] of safeEntries(current)) find(child, [...path, key]);
  }
  find(value, []);
  candidates.sort((a, b) => Number(b.columns.length > 0) - Number(a.columns.length > 0) || a.path.split('.').length - b.path.split('.').length);
  const candidate = candidates[0];
  if (!candidate) return null;
  const { rows, ...schema } = candidate;
  return includePreview ? { ...schema, previewRows: previewRows(rows) } : schema;
}

// A single record is a detail response only when its identifier matches
// the request. This avoids replacing the list API with a different GET.
export function describeDetailResponse(value, request, { includeValues = false } = {}) {
  if (request.method !== 'GET') return null;
  const segments = request.path.split('/');
  const objects = [{ value, path: '' }];
  for (const candidate of objects) {
    const record = candidate.value;
    if (!record || typeof record !== 'object' || Array.isArray(record)) continue;
    const entries = safeEntries(record);
    for (const [key, id] of entries) {
      if (!identifierName(key) || !['string', 'number'].includes(typeof id) || id === '') continue;
      const pathIndex = segments.findLastIndex((segment) => {
        try { return decodeURIComponent(segment) === String(id); } catch { return false; }
      });
      const query = request.query.find((field) =>
        identifierName(field.segments[0]) && String(field.defaultValue) === String(id));
      if (entries.length > 1 && (pathIndex > 0 || query)) {
        return { path: candidate.path, columns: describeResponseFields(record, { includeValues }), identifierPath: key, pathIndex, queryName: query?.segments[0] };
      }
    }
    if (candidate.path.split('.').length < 3) {
      for (const wrapper of ['data', 'result', 'item', 'record', 'payload']) {
        if (record[wrapper]) objects.push({ value: record[wrapper], path: [candidate.path, wrapper].filter(Boolean).join('.') });
      }
    }
  }
  return null;
}

export function captureOperation(capture) {
  return capture.detailResponse ? 'detail' : operationForMethod(capture.method);
}
export function captureOperationLabel(capture) {
  return capture.detailResponse ? '查詢明細' : operationLabel(capture.method);
}

function privateQueryParameter(name) {
  return /token|password|passwd|secret|authorization|cookie|session|apikey|signature|credential|csrf|xsrf/i.test(name.replace(/[^A-Za-z0-9]/g, ''));
}

function queryFields(url, captureDefaults = false, includeValues = false) {
  const names = [...new Set(url.searchParams.keys())].filter((name) => !blocked.has(name));
  return names.slice(0, MAX_FIELDS).map((name) => {
    const values = url.searchParams.getAll(name);
    return {
      segments: [name],
      type: values.length > 1 ? 'array' : detectDateStyle(values[0]) ? 'date' : 'text',
      dateStyle: values.length === 1 ? detectDateStyle(values[0], true) || undefined : undefined,
      itemType: 'string',
      filled: values.some(hasFilledValue),
      includeEmpty: values.some((value) => value === ''),
      ...observation(values, [name], includeValues),
      ...(captureDefaults && !privateQueryParameter(name) && values.every((value) => value.length <= 4096) ? { defaultValue: values.length > 1 ? values : values[0] } : {}),
    };
  });
}

export function captureDetail(value, maxChars = 24000) {
  let truncated = false;
  function redact(current, depth) {
    if (depth > 10) { truncated = true; return '…'; }
    if (Array.isArray(current)) {
      if (current.length > 100) truncated = true;
      return current.slice(0, 100).map((item) => redact(item, depth + 1));
    }
    if (current && typeof current === 'object') {
      const entries = safeEntries(current);
      if (entries.length > 100) truncated = true;
      return Object.fromEntries(entries.slice(0, 100).map(([key, item]) => [
        key, privateQueryParameter(key) ? '••••••' : redact(item, depth + 1),
      ]));
    }
    if (typeof current === 'string' && current.length > 4096) {
      truncated = true;
      return current.slice(0, 4096) + '…';
    }
    return current;
  }
  const safe = redact(value, 0);
  const text = JSON.stringify(safe, null, 2) ?? '';
  return { text: text.length > maxChars ? text.slice(0, maxChars) + '\n…' : text, truncated: truncated || text.length > maxChars };
}

function queryObject(params) {
  return Object.fromEntries([...new Set(params.keys())].filter((key) => !blocked.has(key)).map((key) => {
    const values = params.getAll(key);
    return [key, values.length > 1 ? values : values[0]];
  }));
}

export function describeRequest(request, postData = request.postData, { includeDetails = false } = {}) {
  const url = new URL(request.url);
  const headers = request.headers || {};
  const contentType = Object.entries(headers).find(([key]) => key.toLowerCase() === 'content-type')?.[1] || '';
  let body = [];
  let bodyFormat = 'json';
  let bodyRoot = false;
  let unsupportedBody = false;
  let bodyDetail;
  if (postData) {
    try {
      if (String(contentType).includes('application/x-www-form-urlencoded')) {
        bodyFormat = 'form';
        const form = new URLSearchParams(postData);
        body = queryFields({ searchParams: form }, false, includeDetails).map((field) => ({ ...field, wireKind: field.type === 'array' ? 'array' : 'string' }));
        if (includeDetails) bodyDetail = captureDetail(queryObject(form), 16000);
      } else {
        const parsed = JSON.parse(postData);
        if (includeDetails) bodyDetail = captureDetail(parsed, 16000);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) body = describeFields(parsed, { includeValues: includeDetails });
        else {
          bodyRoot = true;
          body = [{ segments: ['body'], type: fieldType(parsed), wireKind: wireKind(parsed), filled: hasFilledValue(parsed), dateStyle: detectDateStyle(parsed, true) || undefined, booleanStyle: parsed === 'true' || parsed === 'false' ? 'string' : undefined, itemType: Array.isArray(parsed) ? typeof parsed.find((item) => item != null) : undefined, ...observation(parsed, ['body'], includeDetails) }];
        }
      }
    } catch { unsupportedBody = true; }
  } else if (request.hasPostData) unsupportedBody = true;
  return {
    method: request.method.toUpperCase(), origin: url.origin, path: url.pathname,
    query: queryFields(url, request.method.toUpperCase() === 'GET', includeDetails), body, bodyFormat, bodyRoot, unsupportedBody,
    ...(includeDetails ? { requestDetail: { query: captureDetail(queryObject(url.searchParams), 8000), body: bodyDetail, contentType } } : {}),
  };
}

// Repeated requests with the same shape retain distinct observed values,
// while the request/response viewer always shows the most recent exchange.
export function mergeObservedFields(previous = [], current = []) {
  const byPath = new Map(previous.map((field) => [JSON.stringify(field.segments), field]));
  return current.map((field) => ({ ...field, ...combineObservations(byPath.get(JSON.stringify(field.segments)), field) }));
}

function appendDetectedOptions(field, descriptor, mode) {
  if (mode !== 'merge' || !field.detectOptions || !['select', 'checkboxGroup'].includes(field.type)) return;
  const path = descriptor.segments;
  if (path.some(privateQueryParameter)) return;
  const observed = [...new Set([
    ...(field.defaultSource === 'capture' ? optionValues(field.defaultValue) : []),
    ...(descriptor.observedValues || optionValues(descriptor.defaultValue)),
  ])];
  const existing = new Set(optionsFor(field).map((option) => option.value));
  const additions = observed.filter((value) => !existing.has(value));
  if (additions.length) field.options = [field.options?.trim(), ...additions.map((value) => value + '|' + value)].filter(Boolean).join('\n');
}

function applyResponseOptions(page, response, mode) {
  if (mode !== 'merge' || !response?.columns) return;
  const byPath = new Map(response.columns.map((descriptor) => [canonicalFieldPath(formatColumnPath(descriptor.segments)), descriptor]));
  for (const field of [...page.searchFields, ...page.formFields]) {
    const descriptor = byPath.get(canonicalFieldPath(field.dataPath || fieldSourcePath(field)));
    if (descriptor) appendDetectedOptions(field, descriptor, mode);
  }
}

function fieldKey(segments, fields) {
  const base = segments.join('_').replace(/[^A-Za-z0-9_-]/g, '_').replace(/^[^A-Za-z_]+/, '') || 'field';
  let key = blocked.has(base) ? 'field' : base;
  let suffix = 2;
  while (fields.some((field) => field.key === key)) key = base + '_' + suffix++;
  return key;
}
function applyCapturedDefaults(field, descriptor, operation, mode) {
  if (operation === 'list' && Object.hasOwn(descriptor, 'defaultValue')) {
    const manual = field.defaultSource === 'manual' || (!field.defaultSource && hasFilledValue(field.defaultValue));
    if (mode === 'replace' || !manual) {
      field.defaultValue = descriptor.defaultValue;
      field.defaultSource = 'capture';
    } else if (!field.defaultSource) field.defaultSource = 'manual';
  }
  if (!Object.hasOwn(descriptor, 'filled')) return;
  const manual = field.requiredSource === 'manual' || (!field.requiredSource && field.required);
  field.requiredByOperation ||= {};
  field.requiredByOperation[operation] = descriptor.filled;
  if (field.requiredSource !== 'manual' && (mode === 'replace' || !manual)) {
    field.required = Object.values(field.requiredByOperation).some(Boolean);
    field.requiredSource = 'capture';
  } else if (manual && !field.requiredSource) field.requiredSource = 'manual';
}

function mergeField(app, fields, descriptor, source, useRow, operation, mode, endpoint) {
  const path = descriptor.segments.join('.');
  let field = fields.find((field) => field.apiSource === source + ':' + path)
    || fields.find((field) => !field.apiSource && field.key === path);
  if (!field) {
    const key = fieldKey(descriptor.segments, fields);
    field = {
      ...createField(fields), key, label: descriptor.segments.at(-1), type: descriptor.type, capturedType: descriptor.type,
      itemType: descriptor.itemType, dateStyle: descriptor.dateStyle, booleanStyle: descriptor.booleanStyle,
      apiSource: source + ':' + path, dataPath: useRow ? path : '',
    };
    fields.push(field);
    // Vue wraps inserted objects in a reactive proxy.
    field = fields.at(-1);
  } else {
    field.apiSource ||= source + ':' + path;
    if (useRow) field.dataPath ||= path;
    if (field.type === 'text' && ['date', 'checkbox'].includes(descriptor.type)) field.type = descriptor.type;
    field.dateStyle ||= descriptor.dateStyle;
    field.booleanStyle ||= descriptor.booleanStyle;
  }
  if (source === 'body' && descriptor.wireKind) {
    field.capturedType ||= field.type;
    field.wireByOperation ||= {};
    field.wireByOperation[operation] = {
      kind: descriptor.wireKind,
      type: descriptor.type,
      itemType: descriptor.itemType,
      booleanStyle: descriptor.booleanStyle,
      dateStyle: descriptor.dateStyle,
      nullable: descriptor.wireKind === 'null' || Boolean(field.wireByOperation[operation]?.nullable),
      filled: descriptor.filled,
    };
  }
  if (operation === 'list' && source === 'query') {
    field.queryEndpoint = endpoint;
    field.queryActive = true;
    field.queryIncludeEmpty = descriptor.includeEmpty ?? field.queryIncludeEmpty;
  }
  appendDetectedOptions(field, descriptor, mode);
  applyCapturedDefaults(field, descriptor, operation, mode);
  applySavedFieldLabel(app, field);
  return field.key;
}

function mergeJsonBodies(previous, incoming) {
  if (!previous.trim()) return incoming;
  if (!incoming.trim()) return previous;
  try {
    const merge = (oldValue, newValue) => {
      if (!oldValue || !newValue || typeof oldValue !== 'object' || typeof newValue !== 'object'
        || Array.isArray(oldValue) || Array.isArray(newValue)) return newValue;
      const result = Object.create(null);
      for (const [key, value] of Object.entries(oldValue)) if (!blocked.has(key)) result[key] = value;
      for (const [key, value] of Object.entries(newValue)) {
        if (!blocked.has(key)) result[key] = Object.hasOwn(result, key) ? merge(result[key], value) : value;
      }
      return result;
    };
    return JSON.stringify(merge(JSON.parse(previous), JSON.parse(incoming)), null, 2);
  } catch { return incoming; }
}

function toTemplate(entries) {
  const root = Object.create(null);
  for (const { segments, expression } of entries) {
    if (segments.some((key) => blocked.has(key))) continue;
    let target = root;
    for (const key of segments.slice(0, -1)) {
      if (!target[key] || typeof target[key] !== 'object') target[key] = Object.create(null);
      target = target[key];
    }
    target[segments.at(-1)] = '{{' + expression + '}}';
  }
  return JSON.stringify(root, null, 2);
}

function inferredRowKey(columns) {
  const keys = columns.filter(canIdentifyRow).map((column) => column.key);
  return keys.find((key) => key.toLowerCase() === 'id')
    || keys.find((key) => /(?:^|\.)(?:uuid|key|code|no)$/i.test(key))
    || keys.find((key) => identifierName(key))
    || keys[0] || 'id';
}

function rowExpression(page, name) {
  const column = page.columns.find((item) => item.key === name);
  return 'row.' + (column?.key || (/(?:^id$|Id$|_id$|ID$)/.test(name) ? page.rowKey : name));
}

function mutationPath(path, page, operation) {
  if (!['replace', 'update', 'delete'].includes(operation)) return path;
  const segments = path.split('/');
  let index = segments.findLastIndex((part) => /^\d+$|^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(part));
  try {
    const listPath = new URL(page.apis.list.url, 'https://placeholder.invalid').pathname.replace(/\/$/, '');
    if (index < 0 && listPath && path.startsWith(listPath + '/')) {
      const suffix = path.slice(listPath.length + 1).split('/');
      if (suffix.length === 1 && suffix[0]) index = segments.length - 1;
    }
  } catch { /* list API may not be configured yet */ }
  if (index >= 0 && /^(update|edit|replace|delete|save|detail|details)$/i.test(segments[index])) index = -1;
  if (index < 0 && /\d/.test(segments.at(-1)) && !/^v\d+$/i.test(segments.at(-1))) index = segments.length - 1;
  if (index > 0) segments[index] = '{{row.' + page.rowKey + '}}';
  return segments.join('/');
}

/** Update request mappings when the record identifier changes. */
export function setRowKey(page, key) {
  const old = page.rowKey;
  if (old === key) return;
  page.rowKey = key;
  for (const operation of ['detail', 'replace', 'update', 'delete']) {
    const api = page.apis[operation];
    if (!api?.captured) continue;
    if (operation === 'detail' && api.detailIdentifierPath) continue;
    const from = '{{row.' + old + '}}';
    const to = '{{row.' + key + '}}';
    const previousUrl = api.url;
    api.url = api.url.replaceAll(from, to);
    if (api.capturedUrl === previousUrl) api.capturedUrl = api.url;
    api.body = api.body.replaceAll(from, to);
    if (Object.hasOwn(api.bodyRowKinds || {}, 'row.' + old)) {
      api.bodyRowKinds['row.' + key] = api.bodyRowKinds['row.' + old];
      delete api.bodyRowKinds['row.' + old];
    }
    for (const binding of api.queryBindings || []) {
      if (binding.expression === 'row.' + old) binding.expression = 'row.' + key;
    }
  }
}

export function importCapture(app, pageId, capture, { mode = 'merge' } = {}) {
  seedFieldLabels(app);
  const operation = captureOperation(capture);
  if (!operation) throw new Error('無法辨識 HTTP Method：' + capture.method);
  let page = app.pages.find((item) => item.id === pageId);
  if (!page) {
    page = createPage(app.pages);
    app.pages.push(page);
  }
  const api = page.apis[operation];
  if (operation === 'detail') {
    const detail = capture.detailResponse;
    if (!page.columns.length && detail.columns?.length) {
      page.columns = detail.columns.map((field) => applySavedFieldLabel(app, {
        ...createColumn(), key: formatColumnPath(field.segments), type: field.type, dateStyle: field.dateStyle, label: field.segments.at(-1),
      }));
      if (!page.columns.some((column) => column.key === page.rowKey && canIdentifyRow(column))) setRowKey(page, inferredRowKey(page.columns));
    }
    const detailIdentifierPath = detail.identifierPath && page.columns.some((column) => column.key === detail.identifierPath)
      ? detail.identifierPath : '';
    const identityPath = detailIdentifierPath || page.rowKey;
    const segments = capture.path.split('/');
    if (detail.pathIndex > 0) segments[detail.pathIndex] = '{{row.' + identityPath + '}}';
    const staticQuery = new URLSearchParams();
    const queryBindings = [];
    for (const descriptor of capture.query) {
      const name = descriptor.segments[0];
      if (name === detail.queryName) {
        queryBindings.push({ name, expression: 'row.' + identityPath });
      } else if (Object.hasOwn(descriptor, 'defaultValue')) {
        for (const value of [].concat(descriptor.defaultValue)) staticQuery.append(name, value);
      }
    }
    const query = staticQuery.toString();
    const url = (capture.origin === normalizeOrigin(app.site) ? '' : capture.origin) + segments.join('/') + (query ? '?' + query : '');
    Object.assign(api, {
      enabled: true, method: 'GET', url, capturedUrl: url, capturePath: capture.path,
      captureId: capture.id, captured: true, responsePath: detail.path, detailIdentifierPath,
      credentials: capture.credentials || 'same-origin', credentialCaptured: Boolean(capture.credentials),
      headerNames: capture.headerNames || [], queryBindings,
      autoQuery: false, body: '', omitBody: true,
    });
    applyResponseOptions(page, detail, mode);
    return page.id;
  }
  const path = mutationPath(capture.path, page, operation);
  const url = (capture.origin === normalizeOrigin(app.site) ? '' : capture.origin) + path;
  const endpoint = listEndpoint({ url }, app.site);
  const previousEndpoint = listEndpoint(api, app.site);
  const sameEndpoint = previousEndpoint === endpoint;
  const merge = mode === 'merge' && sameEndpoint;
  if (operation === 'list' && !merge) {
    for (const field of page.searchFields) {
      if (!field.apiSource?.startsWith('query:')) continue;
      field.queryActive = false;
      if (!field.queryEndpoint && previousEndpoint) field.queryEndpoint = previousEndpoint;
    }
  }
  const fields = operation === 'list' ? page.searchFields : page.formFields;
  if (merge) {
    const observed = new Set([
      ...capture.query.map((field) => 'query:' + field.segments.join('.')),
      ...capture.body.map((field) => 'body:' + field.segments.join('.')),
    ]);
    // The latest request supplies the defaults. Earlier optional filters
    // stay available, but must not silently constrain this new search.
    for (const field of fields) {
      if (observed.has(field.apiSource)) continue;
      if (operation === 'list' && field.defaultSource === 'capture') field.defaultValue = '';
      if (field.requiredSource === 'capture' && Object.hasOwn(field.requiredByOperation || {}, operation)) {
        field.requiredByOperation[operation] = false;
        field.required = Object.values(field.requiredByOperation).some(Boolean);
      }
    }
  }
  const useRow = ['replace', 'update', 'create'].includes(operation);
  const expressionFor = (descriptor, source) => {
    const path = descriptor.segments.join('.');
    if (operation === 'delete' || (['replace', 'update'].includes(operation) && (path === page.rowKey || path === 'id'))) return rowExpression(page, path);
    const key = mergeField(app, fields, descriptor, source, useRow, operation, mode, endpoint);
    return 'form.' + key;
  };
  const queryMap = new Map((merge ? api.queryBindings || [] : []).map((binding) => [binding.name, binding]));
  for (const descriptor of capture.query) {
    const name = descriptor.segments[0];
    queryMap.set(name, {
      name, expression: expressionFor(descriptor, 'query'),
      includeEmpty: descriptor.includeEmpty ?? queryMap.get(name)?.includeEmpty ?? false,
    });
  }
  const queryBindings = [...queryMap.values()];
  const bodyRowKinds = { ...(merge ? api.bodyRowKinds : {}) };
  const entries = capture.body.map((descriptor) => ({
    segments: descriptor.segments, expression: expressionFor(descriptor, 'body'),
  }));
  for (const [index, entry] of entries.entries()) {
    if (entry.expression.startsWith('row.')) bodyRowKinds[entry.expression] = capture.body[index].wireKind;
  }
  const incomingBody = entries.length ? (capture.bodyRoot ? JSON.stringify('{{' + entries[0].expression + '}}') : toTemplate(entries)) : '';
  const body = merge && api.bodyFormat === capture.bodyFormat ? mergeJsonBodies(api.body || '', incomingBody) : incomingBody;
  Object.assign(api, {
    enabled: true, method: capture.method, url,
    captureId: capture.id, capturePath: capture.path, capturedUrl: url,
    credentials: capture.credentials || 'same-origin', credentialCaptured: Boolean(capture.credentials),
    headerNames: capture.headerNames || [],
    headers: api.headers || '{}', queryBindings, autoQuery: false, body, bodyFormat: capture.bodyFormat, bodyRowKinds,
    captured: true, unsupportedBody: capture.unsupportedBody, omitBody: !body.trim() && operation !== 'replace',
  });
  if (operation === 'list') synchronizeListBindings(page, app.site);
  if (operation === 'list' && capture.response) {
    api.responsePath = capture.response.path;
    if (Array.isArray(capture.response.previewRows)) page.previewRows = capture.response.previewRows;
    const columns = capture.response.columns.map((field) => {
      const key = formatColumnPath(field.segments);
      const existing = page.columns.find((column) => column.key === key);
      if (existing) return applySavedFieldLabel(app, { ...existing, apiInactive: false, type: existing.type === 'date' && !field.dateStyle ? existing.type : field.type, dateStyle: field.dateStyle || existing.dateStyle });
      return applySavedFieldLabel(app, { ...createColumn(), key, type: field.type, dateStyle: field.dateStyle, label: field.segments.at(-1) });
    });
    // An empty list response has no schema; keep previously configured columns.
    if (columns.length) {
      const discovered = new Map(columns.map((column) => [column.key, column]));
      page.columns = page.columns.map((column) => {
        if (discovered.has(column.key)) {
          const updated = discovered.get(column.key);
          discovered.delete(column.key);
          return updated;
        }
        if (mode === 'replace') return { ...column, apiInactive: true };
        // Older schemas represented an entire array as one column. Retain the
        // setting but hide the duplicate when finer-grained columns arrive.
        if (columns.some((item) => item.key.startsWith(column.key + '[]') || item.key.startsWith(column.key + '.'))) {
          return { ...column, hidden: column.hidden ?? (column.priority !== true) };
        }
        return column;
      });
      page.columns.push(...discovered.values());
      if (!page.columns.some((column) => !column.apiInactive && column.key === page.rowKey && canIdentifyRow(column))) setRowKey(page, inferredRowKey(page.columns.filter((column) => !column.apiInactive)));
    }
  }
  applyResponseOptions(page, capture.response, mode);
  return page.id;
}

