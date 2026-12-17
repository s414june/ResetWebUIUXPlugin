export const MAX_TRANSLATION_ITEMS = 100;
export const MAX_TRANSLATION_LENGTH = 256;

export class TranslationError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

export function translationUrl(endpoint) {
  const url = new URL(endpoint || 'https://api.cognitive.microsofttranslator.com');
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Azure Translator 端點必須使用 HTTPS');
  if (url.hostname === 'api.cognitive.microsofttranslator.com' || url.hostname.endsWith('.api.cognitive.microsofttranslator.com')) {
    url.pathname = '/translate';
  } else if (url.hostname.endsWith('.cognitiveservices.azure.com')) {
    url.pathname = '/translator/text/v3.0/translate';
  } else {
    throw new Error('Azure Translator 端點格式不正確');
  }
  url.search = '';
  url.hash = '';
  url.searchParams.set('api-version', '3.0');
  url.searchParams.set('from', 'en');
  url.searchParams.set('to', 'zh-Hant');
  return url;
}

export function validateTexts(texts) {
  if (!Array.isArray(texts) || !texts.length || texts.length > MAX_TRANSLATION_ITEMS
      || texts.some((text) => typeof text !== 'string' || !text.trim() || text.length > MAX_TRANSLATION_LENGTH)) {
    throw new TranslationError('請提供有效的欄位名稱', 400);
  }
}

export async function translateTexts(texts, config = process.env, fetcher = fetch) {
  validateTexts(texts);
  const key = config.AZURE_TRANSLATOR_KEY?.trim();
  if (!key) throw new TranslationError('尚未設定 Azure Translator 金鑰，請填寫 .env', 503);
  const url = translationUrl(config.AZURE_TRANSLATOR_ENDPOINT);
  const region = config.AZURE_TRANSLATOR_REGION?.trim() || 'eastasia';
  let response;
  try {
    response = await fetcher(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Ocp-Apim-Subscription-Key': key,
        'Ocp-Apim-Subscription-Region': region,
      },
      body: JSON.stringify(texts.map((text) => ({ Text: text }))),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new TranslationError('無法連線至 Azure Translator');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const code = data?.error?.code;
    const suffix = typeof code === 'number' ? '（' + code + '）' : '';
    const hints = { 401: '，請確認金鑰與區域', 403: '，請確認 Azure 資源允許連線', 429: '，請稍後再試' };
    throw new TranslationError('Azure Translator HTTP ' + response.status + suffix + (hints[response.status] || ''), 502);
  }
  const result = await response.json().catch(() => null);
  if (!Array.isArray(result) || result.length !== texts.length) throw new TranslationError('Azure Translator 回傳格式不正確');
  const translations = result.map((item) => item?.translations?.find((translation) => translation.to === 'zh-Hant')?.text);
  if (translations.some((text) => typeof text !== 'string' || !text.trim())) throw new TranslationError('Azure Translator 回傳翻譯不完整');
  return translations;
}
