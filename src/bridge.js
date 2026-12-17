import { executeRequest, normalizeOrigin } from './crud.js';
import { apiTarget, hostPattern, replayStorageKey, scopedReplay } from './replay.js';

async function directPermission(url) {
  try { return await chrome.permissions.contains({ origins: [hostPattern(url)] }); }
  catch { return false; }
}

async function executeDirect(api, origin, context, autoBody) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    return await executeRequest(api, origin, context, autoBody, (url, init) => fetch(url, { ...init, redirect: 'error' }), controller.signal);
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('API 請求逾時');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export function createRequester(sourceTab, origin) {
  const directOrigins = new Set();
  const credentialModes = new Map();

  async function executeInSource(api, context, autoBody) {
    const message = JSON.parse(JSON.stringify({ type: 'reset:crud:request', origin, api, context, autoBody }));
    let response;
    try { response = await chrome.tabs.sendMessage(sourceTab, message); }
    catch { throw new Error('原網站連線中斷。請確認網站分頁仍開啟。'); }
    if (!response?.ok) {
      const error = new Error(response?.error || 'API 請求未完成');
      error.code = response?.code;
      throw error;
    }
    return response.result;
  }

  return async (api, context, autoBody) => {
    if (!sourceTab || !globalThis.chrome?.scripting) throw new Error('請從目標網站的 Chrome 擴充功能開啟管理系統。');
    try {
      const tab = await chrome.tabs.get(sourceTab);
      if (normalizeOrigin(tab.url) !== origin) throw new Error('source site changed');
      await chrome.scripting.executeScript({ target: { tabId: sourceTab }, files: ['content.js'] });
    } catch {
      throw new Error('無法連線至原網站分頁，請確認分頁仍停留於目標網站並重新開啟管理系統。');
    }

    const target = apiTarget(api, origin);
    if (!target) throw new Error('API 網址格式不正確。');
    const crossOrigin = target.origin !== origin;
    const key = replayStorageKey(sourceTab);
    const vault = (await chrome.storage.session.get(key))[key];
    const replay = scopedReplay(vault, origin, api);
    const request = { ...api, runtimeHeaders: replay?.headers || {} };
    // Older imported settings defaulted every request to include credentials.
    // Remember the mode that worked for a read on this origin during this tab.
    if (crossOrigin && api.captured && !api.credentialCaptured) {
      request.credentials = replay?.credentials || credentialModes.get(target.origin) || request.credentials;
    }

    if (crossOrigin && directOrigins.has(target.origin) && await directPermission(target)) {
      return await executeDirect(request, origin, context, autoBody);
    }

    try {
      return await executeInSource(request, context, autoBody);
    } catch (error) {
      if (!crossOrigin || error.code !== 'NETWORK_FAILED') throw error;
      const allowed = await directPermission(target);
      if (api.method !== 'GET') {
        if (allowed) {
          directOrigins.add(target.origin);
          throw new Error(error.message + ' 已切換至授權的 API 連線方式；請先確認原操作結果，再重新執行。');
        }
        throw new Error(error.message + ' 請從原網站重新開啟管理系統並允許該 API 網域。請確認原操作結果後再重試。');
      }

      // A captured GET using the old default may trigger a credentialed CORS
      // request even if the source website originally sent no cookies.
      if (api.captured && !api.credentialCaptured && request.credentials === 'include') {
        try {
          const result = await executeInSource({ ...request, credentials: 'same-origin' }, context, autoBody);
          credentialModes.set(target.origin, 'same-origin');
          return result;
        } catch (retryError) {
          if (!allowed && retryError.code !== 'NETWORK_FAILED') throw retryError;
        }
      }

      if (allowed) {
        const result = await executeDirect(request, origin, context, autoBody);
        directOrigins.add(target.origin);
        return result;
      }
      throw new Error(error.message + ' 請從原網站重新開啟管理系統並允許該 API 網域。');
    }
  };
}
