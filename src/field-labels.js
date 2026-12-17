const blocked = new Set(['__proto__', 'prototype', 'constructor']);

export function canonicalFieldPath(value) {
  return String(value || '').trim()
    .replace(/\[\s*\d*\s*\]/g, '[]')
    .replace(/\[([^\]]+)\]/g, '.$1')
    .replace(/\.\[\]/g, '[]')
    .replace(/^\./, '');
}

function leaf(path) {
  return canonicalFieldPath(path).replace(/\[\]/g, '').split('.').filter(Boolean).at(-1) || '';
}

export function fieldSourcePath(field) {
  const source = field.apiSource?.slice(field.apiSource.indexOf(':') + 1);
  return canonicalFieldPath(source || field.dataPath || field.key);
}

function allFields(app) {
  return app.pages.flatMap((page) => [...page.searchFields, ...page.formFields, ...page.columns]);
}

function validPath(path) {
  return Boolean(path) && !path.replace(/\[\]/g, '').split('.').some((part) => blocked.has(part));
}

function isDefaultLabel(field, path) {
  return !field.label?.trim() || ['新欄位', field.key, path, leaf(path)].includes(field.label) || canonicalFieldPath(field.label) === path;
}

// The existing configuration may predate the label memory. Seed custom labels
// once without replacing newer choices already stored in the workspace.
export function seedFieldLabels(app) {
  app.fieldLabels ||= {};
  for (const field of allFields(app)) {
    const path = fieldSourcePath(field);
    if (validPath(path) && !field.labelFromMemory && !isDefaultLabel(field, path) && !Object.hasOwn(app.fieldLabels, path)) {
      app.fieldLabels[path] = field.label.trim();
    }
  }
}

function labelForPath(labels, path) {
  if (Object.hasOwn(labels, path)) return labels[path];
  const name = leaf(path);
  const alternatives = new Set(Object.entries(labels).filter(([key]) => leaf(key) === name).map(([, label]) => label));
  return alternatives.size === 1 ? alternatives.values().next().value : undefined;
}

export function savedFieldLabel(app, path, fallback) {
  path = canonicalFieldPath(path);
  return labelForPath(app.fieldLabels || {}, path) ?? labelForPath(app.fieldTranslations || {}, path) ?? fallback;
}

export function applySavedFieldLabel(app, field) {
  const path = fieldSourcePath(field);
  if (!field.labelFromMemory && !isDefaultLabel(field, path)) return field;
  const fallback = leaf(path) || field.key || field.label;
  const label = savedFieldLabel(app, path, fallback);
  field.label = label;
  field.labelFromMemory = label !== fallback;
  return field;
}

export function rememberFieldLabel(app, field) {
  const path = fieldSourcePath(field);
  const label = field.label?.trim();
  if (!label || !validPath(path)) return;
  field.labelFromMemory = false;
  seedFieldLabels(app);
  app.fieldLabels[path] = label;
  // Existing controls with an untouched API name also benefit from the new
  // choice, while independently renamed controls keep their own labels.
  for (const other of allFields(app)) {
    if (other.id === field.id) continue;
    const source = fieldSourcePath(other);
    if (other.labelFromMemory || isDefaultLabel(other, source)) applySavedFieldLabel(app, other);
  }
}

function humanReadableName(path) {
  const name = leaf(path);
  if (!/^[A-Za-z0-9_ -]+$/.test(name) || !/[A-Za-z]/.test(name)) return '';
  return name.replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function fieldTranslationText(field) {
  const path = fieldSourcePath(field);
  if (!validPath(path)) return '';
  const text = humanReadableName(path);
  return text.length <= 256 ? text : '';
}

export function translationTargets(app, page, { retranslate = false } = {}) {
  seedFieldLabels(app);
  const targets = new Map();
  for (const field of [...page.searchFields, ...page.formFields, ...page.columns]) {
    const path = fieldSourcePath(field);
    if (!validPath(path) || (!field.labelFromMemory && !isDefaultLabel(field, path))) continue;
    const manual = labelForPath(app.fieldLabels || {}, path);
    const translated = labelForPath(app.fieldTranslations || {}, path);
    if (manual !== undefined || (!retranslate && translated !== undefined)) {
      applySavedFieldLabel(app, field);
      continue;
    }
    const text = fieldTranslationText(field);
    if (!text) continue;
    targets.set(path, { path, text });
  }
  return [...targets.values()];
}

export function applyTranslatedLabels(app, page, translations, options) {
  const current = new Set(translationTargets(app, page, options).map(({ path }) => path));
  app.fieldTranslations ||= {};
  let count = 0;
  for (const { path, label } of translations) {
    if (!current.has(path) || typeof label !== 'string' || !label.trim()) continue;
    app.fieldTranslations[path] = label.trim();
    count++;
  }
  if (count) for (const field of allFields(app)) applySavedFieldLabel(app, field);
  return count;
}
