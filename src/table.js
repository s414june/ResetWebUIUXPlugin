import { rocDisplay } from './dates.js';
const blocked = new Set(['__proto__', 'prototype', 'constructor']);
const objectValue = (value) => value !== null && typeof value === 'object';

export function pathSegments(path) {
  return String(path || '').replace(/\[\]/g, '.[]').replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
}

export function formatColumnPath(segments) {
  return segments.reduce((path, segment) => segment === '[]' ? path + '[]' : path ? path + '.' + segment : segment, '');
}

export function readColumn(row, path) {
  const segments = pathSegments(path);
  function walk(value, index) {
    if (index === segments.length) return value;
    const key = segments[index];
    if (key === '[]') return Array.isArray(value) ? value.map((entry) => walk(entry, index + 1)) : [];
    if (blocked.has(key) || value == null || !Object.hasOwn(Object(value), key)) return undefined;
    return walk(value[key], index + 1);
  }
  return walk(row, 0);
}

export function isPriorityColumn(column, rows = []) {
  if (typeof column.priority === 'boolean') return column.priority;
  if (pathSegments(column.key).length > 1 || column.key.includes('[]') || ['array', 'json', 'object'].includes(column.type)) return false;
  return !rows.some((row) => objectValue(readColumn(row, column.key)));
}

export function tableColumns(columns, rows = []) {
  const visible = [];
  const details = [];
  for (const column of columns) {
    if (column.hidden || column.apiInactive) continue;
    (isPriorityColumn(column, rows) ? visible : details).push(column);
  }
  return { visible, details };
}

export function canIdentifyRow(column) {
  return !column.key.includes('[]') && !['json', 'array', 'object'].includes(column.type);
}

export function cellText(value, column) {
  if (value === null || value === undefined || value === '') return '—';
  if (value === true || value === 'true') return '是';
  if (value === false || value === 'false') return '否';
  if (Array.isArray(value)) return value.length ? value.map((item) => cellText(item, column)).join('、') : '—';
  if (column?.rocYear) value = rocDisplay(value);
  return objectValue(value) ? JSON.stringify(value) : String(value);
}

// One expanded detail row can contain normal key/value pairs and one or more
// arrays of records. Each array gets its own table with relative field paths.
export function detailGroups(row, columns, hiddenLinks = []) {
  const fields = [];
  const arrays = new Map();
  for (const column of columns) {
    const parts = pathSegments(column.key);
    const wildcard = parts.indexOf('[]');
    if (wildcard === -1) {
      fields.push({ column, value: readColumn(row, column.key) });
      continue;
    }
    const path = formatColumnPath(parts.slice(0, wildcard));
    let group = arrays.get(path);
    if (!group) {
      const value = readColumn(row, path);
      group = { path, rows: Array.isArray(value) ? value : [], columns: [] };
      arrays.set(path, group);
    }
    const key = formatColumnPath(parts.slice(wildcard + 1));
    const nested = { ...column, key, priority: !key.includes('[]') && !['array', 'json', 'object'].includes(column.type) };
    group.columns.push(nested);
  }
  for (const column of hiddenLinks) {
    const parts = pathSegments(column.key);
    const wildcard = parts.indexOf('[]');
    if (wildcard === -1) continue;
    const group = arrays.get(formatColumnPath(parts.slice(0, wildcard)));
    if (group) group.columns.push({ ...column, key: formatColumnPath(parts.slice(wildcard + 1)) });
  }
  return { fields, arrays: [...arrays.values()] };
}
