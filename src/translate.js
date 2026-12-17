import { applyTranslatedLabels, fieldSourcePath, fieldTranslationText, rememberFieldLabel, translationTargets } from './field-labels.js';
import { getApps } from './crud.js';

const port = typeof __TRANSLATOR_PORT__ === 'undefined' ? '4318' : __TRANSLATOR_PORT__;
const translateUrl = 'http://127.0.0.1:' + port + '/api/translate';
const batchSize = 100;
const cacheKey = 'reset.translations.zh-Hant';
const normalizedText = (text) => text.trim().toLowerCase();

export async function requestTranslations(texts, fetcher = fetch) {
  let response;
  try {
    response = await fetcher(translateUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts }),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new Error('無法連線至翻譯服務，請確認已啟動 Azure 翻譯服務。');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || '翻譯服務暫時無法使用');
  if (!Array.isArray(result?.translations) || result.translations.length !== texts.length) throw new Error('翻譯服務回應格式不正確');
  return result.translations;
}

async function getTranslationCache() {
  const stored = globalThis.chrome?.storage?.local
    ? (await chrome.storage.local.get(cacheKey))[cacheKey]
    : globalThis.localStorage ? JSON.parse(localStorage.getItem(cacheKey) || 'null') : null;
  if (stored) return new Map(Object.entries(stored));
  // Earlier versions saved translations inside each management system.
  // Reuse those results when a system is imported on another domain.
  const cache = new Map();
  if (globalThis.chrome?.storage?.local || globalThis.localStorage) {
    for (const app of await getApps()) {
      for (const [path, label] of Object.entries(app.fieldTranslations || {})) {
        const text = fieldTranslationText({ key: path });
        if (text && typeof label === 'string' && label.trim()) cache.set(normalizedText(text), label);
      }
    }
  }
  return cache;
}

async function saveTranslationCache(cache) {
  const data = Object.fromEntries(cache);
  if (globalThis.chrome?.storage?.local) await chrome.storage.local.set({ [cacheKey]: data });
  else if (globalThis.localStorage) localStorage.setItem(cacheKey, JSON.stringify(data));
}

export async function requestCachedTranslations(texts, { refresh = false } = {}, request = requestTranslations) {
  const transaction = async () => {
    const cache = await getTranslationCache();
    const missing = new Map();
    for (const text of texts) {
      const key = normalizedText(text);
      if (refresh || !cache.has(key)) missing.set(key, text);
    }
    if (missing.size) {
      const values = [...missing.values()];
      const results = await request(values);
      for (const [index, key] of [...missing.keys()].entries()) {
        const label = results[index];
        if (typeof label !== 'string' || !label.trim()) throw new Error('翻譯服務未回傳有效名稱');
        cache.set(key, label.trim());
      }
    }
    await saveTranslationCache(cache);
    return texts.map((text) => cache.get(normalizedText(text)));
  };
  return globalThis.navigator?.locks ? navigator.locks.request(cacheKey, transaction) : transaction();
}

export async function translatePageFields(app, page, options = {}, request = requestCachedTranslations) {
  const targets = translationTargets(app, page, options);
  if (!targets.length) return 0;
  const unique = [...new Set(targets.map(({ text }) => text))];
  const labels = new Map();
  for (let index = 0; index < unique.length; index += batchSize) {
    const batch = unique.slice(index, index + batchSize);
    const result = await request(batch);
    for (const [position, text] of batch.entries()) labels.set(text, result[position]);
  }
  return applyTranslatedLabels(app, page, targets.map(({ path, text }) => ({ path, label: labels.get(text) })), options);
}

export async function translateFieldName(app, field, request = (texts) => requestCachedTranslations(texts, { refresh: true })) {
  const text = fieldTranslationText(field);
  if (!text) return false;
  const initialLabel = field.label;
  const path = fieldSourcePath(field);
  const [translation] = await request([text]);
  if (typeof translation !== 'string' || !translation.trim()) throw new Error('翻譯服務未回傳有效名稱');
  if (field.label !== initialLabel || fieldSourcePath(field) !== path) return false;
  field.label = translation.trim();
  rememberFieldLabel(app, field);
  return true;
}
