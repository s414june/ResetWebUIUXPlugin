import { applyTranslatedLabels, fieldSourcePath, fieldTranslationText, rememberFieldLabel, translationTargets } from './field-labels.js';

const port = typeof __TRANSLATOR_PORT__ === 'undefined' ? '4318' : __TRANSLATOR_PORT__;
const translateUrl = 'http://127.0.0.1:' + port + '/api/translate';
const batchSize = 100;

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

export async function translatePageFields(app, page, options = {}, request = requestTranslations) {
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

export async function translateFieldName(app, field, request = requestTranslations) {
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
