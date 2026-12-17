import { captureDetail, describeDetailResponse, describeRequest, describeResponse, mergeObservedFields } from './capture.js';
import { METHODS, normalizeOrigin } from './crud.js';
import { replayHeaders, replayStorageKey, requestSentCookies } from './replay.js';

const sessions = new Map();
const MAX_RECORDS = 60;
const MAX_BYTES = 2_000_000;
const MAX_CAPTURE_BYTES = 3_000_000;
const keyFor = (tabId) => 'reset.capture.' + tabId;
const debuggee = (tabId) => ({ tabId });

function snapshot(session) {
  return { site: session.site, records: session.records, active: session.active };
}

function persist(session) {
  const data = JSON.parse(JSON.stringify(snapshot(session)));
  const vault = JSON.parse(JSON.stringify({ site: session.site, records: session.headers }));
  session.write = session.write.catch(() => {}).then(() => chrome.storage.session.set({
    [keyFor(session.tabId)]: data,
    [replayStorageKey(session.tabId)]: vault,
  }));
  return session.write;
}

async function getCapture(tabId, site) {
  const session = sessions.get(tabId);
  if (session && session.site === site) return snapshot(session);
  const stored = (await chrome.storage.session.get(keyFor(tabId)))[keyFor(tabId)];
  return { site, active: false, records: stored?.site === site ? stored.records : [] };
}

async function start(tabId, site) {
  const current = sessions.get(tabId);
  if (current?.active && current.site === site) return snapshot(current);
  if (current?.active) await stop(tabId);
  const tab = await chrome.tabs.get(tabId);
  if (normalizeOrigin(tab.url) !== site) throw new Error('請在目標網站分頁開始偵測。');
  const previous = await getCapture(tabId, site);
  const stored = (await chrome.storage.session.get(replayStorageKey(tabId)))[replayStorageKey(tabId)];
  const session = {
    tabId, site, records: previous.records, pending: new Map(), extras: new Map(),
    headers: stored?.site === site ? stored.records : {}, active: true, write: Promise.resolve(),
  };
  await chrome.debugger.attach(debuggee(tabId), '1.3');
  sessions.set(tabId, session);
  try {
    await chrome.debugger.sendCommand(debuggee(tabId), 'Network.enable', {
      maxTotalBufferSize: 8_000_000, maxResourceBufferSize: MAX_BYTES, maxPostDataSize: 256_000,
    });
    await persist(session);
    return snapshot(session);
  } catch (error) {
    await stop(tabId);
    throw error;
  }
}

async function stop(tabId) {
  const session = sessions.get(tabId);
  if (!session) return;
  session.active = false;
  session.pending.clear();
  session.extras.clear();
  try { await chrome.debugger.detach(debuggee(tabId)); } catch { /* 已由 Chrome 關閉 */ }
  await persist(session);
}

function recordKey(record) {
  return [record.method, record.origin, record.path, record.query.map((field) => field.segments[0]).sort().join(','), record.body.map((field) => field.segments.join('.')).sort().join(',')].join('|');
}

function retainedRecords(records) {
  let size = 0;
  const retained = [];
  for (const record of records.slice(0, MAX_RECORDS)) {
    size += new TextEncoder().encode(JSON.stringify(record)).length;
    if (retained.length && size > MAX_CAPTURE_BYTES) break;
    retained.push(record);
  }
  return retained;
}

async function finish(session, requestId, encodedLength = 0) {
  const pending = session.pending.get(requestId);
  if (!pending) return;
  session.pending.delete(requestId);
  if (!session.active || !pending.isApi) return;
  const record = await pending.description;
  if (!record || !session.active) return;
  let response = null;
  let detailResponse = null;
  let responseDetail = null;
  if (encodedLength <= MAX_BYTES && pending.status && pending.status !== 204) {
    try {
      const data = await chrome.debugger.sendCommand(debuggee(session.tabId), 'Network.getResponseBody', { requestId });
      if (data.body.length <= MAX_BYTES) {
        const raw = data.base64Encoded ? new TextDecoder().decode(Uint8Array.from(atob(data.body), (char) => char.charCodeAt(0))) : data.body;
        try {
          const parsed = JSON.parse(raw);
          responseDetail = captureDetail(parsed);
          detailResponse = describeDetailResponse(parsed, record, { includeValues: true });
          if (!detailResponse) response = describeResponse(parsed, { includePreview: record.method === 'GET', includeValues: true });
        } catch {
          if (pending.mimeType?.startsWith('text/')) responseDetail = captureDetail(raw);
        }
      }
    } catch { /* Unsupported or unavailable response bodies still expose request schema. */ }
  }
  if (!session.active) return;
  const key = recordKey(record);
  const previous = session.records.find((item) => recordKey(item) === key);
  const previousResponse = previous?.response;
  let capturedResponse = response;
  if (response && !response.columns.length && previousResponse?.path === response.path) {
    capturedResponse = { ...response, columns: previousResponse.columns };
  } else if (response && previousResponse?.path === response.path) {
    capturedResponse = { ...response, columns: mergeObservedFields(previousResponse.columns, response.columns) };
  } else if (!response && previousResponse) {
    // Preserve known schema after an unsuccessful request, but the imported
    // preview must belong to the current recording.
    capturedResponse = { ...previousResponse, previewRows: [] };
  }
  const entry = {
    ...record,
    query: mergeObservedFields(previous?.query, record.query),
    body: mergeObservedFields(previous?.body, record.body),
    id: previous?.id || crypto.randomUUID(),
    status: pending.status || 0,
    statusText: pending.statusText || '',
    response: capturedResponse,
    detailResponse: detailResponse && previous?.detailResponse?.path === detailResponse.path
      ? { ...detailResponse, columns: mergeObservedFields(previous.detailResponse.columns, detailResponse.columns) }
      : detailResponse || (!response ? previous?.detailResponse : null),
    responseDetail,
    responseMimeType: pending.mimeType || '',
    capturedAt: Date.now(),
    credentials: record.origin !== session.site && pending.cookieSent ? 'include' : 'same-origin',
    headerNames: Object.keys(pending.headers),
  };
  session.records = retainedRecords([entry, ...session.records.filter((item) => item.id !== entry.id)]);
  session.headers[entry.id] = { origin: entry.origin, path: entry.path, method: entry.method, headers: pending.headers, credentials: entry.credentials, capturedAt: entry.capturedAt };
  const retained = new Set(session.records.map((item) => item.id));
  for (const id of Object.keys(session.headers)) if (!retained.has(id)) delete session.headers[id];
  await persist(session);
}

chrome.debugger.onEvent.addListener((source, method, params) => {
  const session = sessions.get(source.tabId);
  if (!session?.active) return;
  if (method === 'Network.requestWillBeSent') {
    if (params.type && !['Fetch', 'XHR'].includes(params.type)) return;
    if (normalizeOrigin(params.documentURL) !== session.site) return;
    if (!['http:', 'https:'].includes(new URL(params.request.url).protocol)) return;
    const request = params.request;
    if (!METHODS.includes(request.method.toUpperCase())) return;
    const description = (async () => {
      try {
        let postData = request.postData;
        if (request.hasPostData && !postData) {
          try {
            const result = await chrome.debugger.sendCommand(debuggee(session.tabId), 'Network.getRequestPostData', { requestId: params.requestId });
            postData = result.postData;
          } catch { /* Request body may be unavailable. */ }
        }
        return describeRequest(request, postData, { includeDetails: true });
      } catch { return null; }
    })();
    if (session.pending.size >= 150) session.pending.delete(session.pending.keys().next().value);
    const extra = session.extras.get(params.requestId);
    session.extras.delete(params.requestId);
    session.pending.set(params.requestId, {
      description, isApi: ['Fetch', 'XHR'].includes(params.type), status: 0,
      headers: replayHeaders(request.headers),
      cookieSent: requestSentCookies(request.headers) || Boolean(extra?.cookieSent),
    });
  } else if (method === 'Network.requestWillBeSentExtraInfo') {
    const extra = { cookieSent: requestSentCookies(params.headers, params.associatedCookies) };
    const pending = session.pending.get(params.requestId);
    if (pending) {
      pending.cookieSent ||= extra.cookieSent;
    } else {
      if (session.extras.size >= 150) session.extras.delete(session.extras.keys().next().value);
      session.extras.set(params.requestId, extra);
    }
  } else if (method === 'Network.responseReceived') {
    const pending = session.pending.get(params.requestId);
    if (pending) {
      pending.isApi ||= ['Fetch', 'XHR'].includes(params.type);
      pending.status = params.response.status;
      pending.statusText = params.response.statusText;
      pending.mimeType = params.response.mimeType;
    }
  } else if (method === 'Network.loadingFinished') {
    void finish(session, params.requestId, params.encodedDataLength).catch(() => {});
  } else if (method === 'Network.loadingFailed') {
    session.pending.delete(params.requestId);
    session.extras.delete(params.requestId);
  }
});

chrome.debugger.onDetach.addListener((source) => {
  const session = sessions.get(source.tabId);
  if (!session) return;
  session.active = false;
  session.pending.clear();
  session.extras.clear();
  void persist(session).catch(() => {});
});

chrome.tabs.onUpdated.addListener((tabId, change) => {
  const session = sessions.get(tabId);
  if (!change.url) return;
  const origin = normalizeOrigin(change.url);
  if (session && origin !== session.site) {
    session.headers = {};
    void stop(tabId).catch(() => {});
  } else if (!session) {
    const key = replayStorageKey(tabId);
    void chrome.storage.session.get(key).then((stored) => {
      if (stored[key] && stored[key].site !== origin) return chrome.storage.session.remove(key);
    }).catch(() => {});
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  const session = sessions.get(tabId);
  sessions.delete(tabId);
  if (session) session.active = false;
  const remove = () => chrome.storage.session.remove([keyFor(tabId), replayStorageKey(tabId)]).catch(() => {});
  if (session) void session.write.finally(remove);
  else void remove();
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !message?.type?.startsWith('reset:capture:')) return;
  const { tabId, site, type } = message;
  if (!Number.isInteger(tabId) || !normalizeOrigin(site)) return;
  const run = async () => {
    if (type === 'reset:capture:start') return await start(tabId, site);
    if (type === 'reset:capture:stop') await stop(tabId);
    if (type === 'reset:capture:clear') {
      const session = sessions.get(tabId);
      if (session) { session.records = []; session.headers = {}; session.pending.clear(); session.extras.clear(); await persist(session); }
      else await chrome.storage.session.remove([keyFor(tabId), replayStorageKey(tabId)]);
    }
    return await getCapture(tabId, site);
  };
  run().then((state) => respond({ ok: true, state })).catch((error) => respond({ ok: false, error: error.message }));
  return true;
});
