import { executeRequest, normalizeOrigin } from './crud.js';

// This script executes in the original website tab. It only handles extension
// messages and has no rendered DOM or injected styles.
if (!globalThis.__resetCrudBridge) {
  globalThis.__resetCrudBridge = true;
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.type !== 'reset:crud:request' || sender.id !== chrome.runtime.id) return;
    if (normalizeOrigin(message.origin) !== location.origin) {
      respond({ ok: false, error: '原網站分頁已切換至其他網域，請重新開啟自訂管理系統。' });
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    executeRequest(message.api, location.origin, message.context, message.autoBody, fetch, controller.signal)
      .then((result) => respond({ ok: true, result }))
      .catch((error) => respond({ ok: false, error: error.name === 'AbortError' ? 'API 請求逾時' : error.message, code: error.code }))
      .finally(() => clearTimeout(timeout));
    return true;
  });
}
