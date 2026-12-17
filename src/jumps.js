import { fullUpdatePayload, initialValues, readPath, searchFieldsForApi } from './crud.js';
import { readColumn } from './table.js';

const reserved = new Set(['__proto__', 'constructor', 'prototype']);
const validPath = (path) => path && !path.split('.').some((part) => !part || reserved.has(part));

function hasBinding(api, field) {
  const paths = ['form.' + field.key, 'search.' + field.key];
  return api.autoQuery || (api.queryBindings || []).some((binding) => paths.includes(binding.expression))
    || [...(api.url || '').matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].some((match) => paths.includes(match[1]));
}

// Only show fields actually bound to the destination GET request.
export function jumpTargets(page) {
  if (!page) return [];
  const targets = [];
  const list = page.apis.list;
  if (list?.enabled && list.method === 'GET') {
    for (const field of searchFieldsForApi(page).filter((item) => hasBinding(list, item))) {
      const apiName = field.apiSource?.split(':').slice(1).join(':') || field.key;
      targets.push({ value: 'list:' + field.id, kind: 'list', fieldId: field.id, label: '查詢 · ' + field.label + '（' + apiName + '）', url: list.url });
    }
  }
  const detail = page.apis.detail;
  if (detail?.enabled && detail.method === 'GET') {
    const rowPaths = new Set([
      ...[...(detail.url || '').matchAll(/\{\{\s*row\.([^{}]+?)\s*\}\}/g)].map((match) => match[1]),
      ...(detail.queryBindings || []).filter((binding) => binding.expression.startsWith('row.')).map((binding) => binding.expression.slice(4)),
    ]);
    for (const path of rowPaths) {
      if (!validPath(path)) continue;
      const field = page.columns.find((column) => column.key === path);
      targets.push({ value: path === page.rowKey ? 'detail' : 'detail:' + path, kind: 'detail', rowPath: path, label: '明細 · ' + (field?.label || path) + '（' + path + '）', url: detail.url });
    }
  }
  return targets;
}

export function resolveJumpTarget(pages, rule) {
  const page = pages.find((item) => item.id === rule.targetPageId);
  const target = jumpTargets(page).find((item) => item.value === rule.target);
  return page && target ? { page, target } : null;
}

export function isJumpValue(value) {
  return (typeof value === 'string' && Boolean(value.trim())) || (typeof value === 'number' && Number.isFinite(value));
}

export function jumpChoices(columns, row, pages) {
  const choices = [];
  for (const column of columns) {
    if (column.apiInactive || !column.jumpLinks?.length) continue;
    const value = readColumn(row, column.key);
    if (!isJumpValue(value)) continue;
    for (const rule of column.jumpLinks) {
      const destination = resolveJumpTarget(pages, rule);
      if (!destination) continue;
      choices.push({ id: column.id + ':' + rule.id, label: rule.label?.trim() || destination.page.name, targetPageId: rule.targetPageId, target: rule.target, value });
    }
  }
  return choices;
}

export function jumpSearchValues(page, fields, jump) {
  const values = initialValues(fields);
  const target = jump && jumpTargets(page).find((item) => item.value === jump.target);
  if (target?.kind !== 'list' || !isJumpValue(jump.value)) return values;
  const field = fields.find((item) => item.id === target.fieldId);
  if (field) values[field.key] = initialValues([{ ...field, defaultValue: jump.value }])[field.key];
  return values;
}

export function detailJumpRequest(page, jump) {
  const target = jump && jumpTargets(page).find((item) => item.value === jump.target);
  if (target?.kind !== 'detail' || !isJumpValue(jump.value)) return null;
  return {
    path: target.rowPath, value: jump.value,
    row: fullUpdatePayload({}, [{ key: 'identifier', dataPath: target.rowPath }], { identifier: jump.value }),
  };
}

export function detailJumpRecord(api, result, request) {
  const record = readPath(result.data, api.responsePath);
  if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('明細 API 沒有回傳資料');
  const identity = readPath(record, request.path);
  if (identity != null && String(identity) !== String(request.value)) throw new Error('明細 API 回傳的資料識別值不符');
  return identity == null ? fullUpdatePayload(record, [{ key: 'identifier', dataPath: request.path }], { identifier: request.value }) : record;
}
