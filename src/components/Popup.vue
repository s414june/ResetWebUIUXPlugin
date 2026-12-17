<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { createAppConfig, findAppForSite, getApps, normalizeOrigin } from '../crud.js';
import { captureOperation, captureOperationLabel, importCapture } from '../capture.js';
import { externalApiPermissions } from '../replay.js';
import Icon from './Icon.vue';
import Brand from './Brand.vue';

const apps = ref([]);
const site = ref('');
const tab = ref(null);
const loading = ref(true);
const busy = ref(false);
const error = ref('');
const workspace = computed(() => findAppForSite(apps.value, site.value));
const siteMatches = computed(() => !workspace.value || normalizeOrigin(workspace.value.site) === site.value);
const otherWorkspaces = computed(() => apps.value.filter((app) => app.id !== workspace.value?.id));
const capture = ref({ active: false, records: [] });
const selectedId = ref('');
const targetPageId = ref('');
const importMode = ref('merge');
const selectedCapture = computed(() => capture.value.records.find((record) => record.id === selectedId.value));
watch([selectedId, targetPageId], () => { importMode.value = 'merge'; });

let poll;
const extension = Boolean(globalThis.chrome?.tabs?.query);
onMounted(async () => {
  try {
    if (extension) {
      [tab.value] = await chrome.tabs.query({ active: true, currentWindow: true });
      site.value = normalizeOrigin(tab.value?.url || '');
    }
    apps.value = await getApps();
    targetPageId.value = workspace.value?.pages[0]?.id || '';
    if (extension && site.value && siteMatches.value) {
      await captureCommand('get');
      poll = setInterval(() => captureCommand('get', true), 1000);
    }
  } catch (err) { error.value = err.message; }
  finally { loading.value = false; }
});

onBeforeUnmount(() => clearInterval(poll));

async function captureCommand(action, quiet = false) {
  if (!site.value || !tab.value?.id) return;
  try {
    const response = await chrome.runtime.sendMessage({ type: 'reset:capture:' + action, tabId: tab.value.id, site: site.value });
    if (!response?.ok) throw new Error(response?.error || '無法使用 API 偵測');
    capture.value = response.state;
    if (!capture.value.records.some((item) => item.id === selectedId.value)) selectedId.value = capture.value.records[0]?.id || '';
  } catch (err) {
    if (!quiet) error.value = err.message;
  }
}
async function toggleCapture() {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try { await captureCommand(capture.value.active ? 'stop' : 'start'); }
  finally { busy.value = false; }
}
async function reloadWebsite() {
  try { await chrome.tabs.reload(tab.value.id); window.close(); }
  catch (err) { error.value = err.message; }
}
async function importSelected() {
  if (!selectedCapture.value || busy.value || !siteMatches.value) return;
  busy.value = true;
  error.value = '';
  try {
    const record = JSON.parse(JSON.stringify(selectedCapture.value));
    const existing = findAppForSite(await getApps(), site.value);
    if (existing && normalizeOrigin(existing.site) !== site.value) throw new Error('此網域的原網站為 ' + existing.site + '，請回到該網址匯入。');
    const selectedPage = existing?.id === workspace.value?.id ? targetPageId.value : existing?.pages[0]?.id;
    if (selectedPage && !existing?.pages.some((page) => page.id === selectedPage)) throw new Error('該頁面已變更，請重新開啟彈窗。');
    const app = existing ? JSON.parse(JSON.stringify(existing)) : createAppConfig(site.value);
    const original = JSON.parse(JSON.stringify(app));
    const operation = captureOperation(record);
    const pageId = importCapture(app, existing ? selectedPage : app.pages[0].id, record, { mode: importMode.value });
    const id = crypto.randomUUID();
    const tabName = operation === 'list' ? (record.response?.columns.length ? 'table' : 'search') : ['delete', 'detail'].includes(operation) ? 'api' : 'form';
    await chrome.storage.session.set({ ['reset.import.' + id]: { app, original, pageId, tabName, record, tabId: tab.value.id, operation, mode: importMode.value } });
    if (capture.value.active) await captureCommand('stop');
    await chrome.tabs.create({ url: chrome.runtime.getURL('index.html?import=' + id) });
    window.close();
  } catch (err) { error.value = err.message; }
  finally { busy.value = false; }
}

async function designer(app, useSite = true) {
  const params = new URLSearchParams();
  if (app) params.set('id', app.id);
  else if (useSite && site.value) params.set('site', site.value);
  if (tab.value?.id && (!app || normalizeOrigin(app.site) === site.value)) params.set('tab', String(tab.value.id));
  const path = 'index.html' + (params.size ? '?' + params : '');
  if (!extension) { location.href = path; return; }
  try { await chrome.tabs.create({ url: chrome.runtime.getURL(path) }); window.close(); }
  catch (err) { error.value = err.message; }
}
async function launch(app) {
  if (busy.value || !tab.value?.id) return;
  if (normalizeOrigin(app.site) !== site.value) return;
  busy.value = true;
  error.value = '';
  try {
    const origins = externalApiPermissions(app);
    if (origins.length) {
      // Ask only for domains configured in this saved management system.
      try { await chrome.permissions.request({ origins }); } catch { /* Original website requests can still work. */ }
    }
    await chrome.scripting.executeScript({ target: { tabId: tab.value.id }, files: ['content.js'] });
    const path = 'runtime.html?app=' + encodeURIComponent(app.id) + '&tab=' + tab.value.id;
    await chrome.tabs.create({ url: chrome.runtime.getURL(path) });
    window.close();
  } catch (err) { error.value = err.message; }
  finally { busy.value = false; }
}
</script>
<template>
  <div class="w-[440px] max-h-[600px] min-w-[340px] overflow-auto bg-slate-50 text-slate-800">
    <header class="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4"><Brand /><button class="icon-btn" title="編輯管理系統" @click="designer(workspace)"><Icon name="settings" /></button></header>
    <main class="space-y-4 p-5">
      <div class="panel flex items-center gap-3 p-3.5">
        <div class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary"><Icon name="globe" /></div>
        <div class="min-w-0"><div class="text-xs font-semibold text-slate-500">目前網站</div><div class="mt-1 truncate text-sm font-semibold text-slate-900">{{ site || (loading ? '載入中…' : '尚無可使用的網站') }}</div></div>
      </div>
      <div v-if="error" role="alert" class="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-danger">{{ error }}</div>
      <div v-if="site && !siteMatches" class="rounded-lg bg-amber-50 p-3 text-xs text-warning">此網域的管理系統原網站為 {{ workspace.site }}，請回到該網址偵測及開啟。</div>
      <section v-if="site && siteMatches" class="panel space-y-3 p-3.5">
        <div class="flex items-center justify-between gap-2">
          <div><h2 class="text-sm font-bold">API 自動偵測</h2><p class="mt-1 text-xs" :class="capture.active ? 'font-semibold text-success' : 'text-slate-500'">{{ capture.active ? '偵測中 · 回網站操作即可擷取' : '偵測網站 API 並匯入欄位' }}</p></div>
          <button class="btn !px-3 !py-2" :class="capture.active ? 'btn-secondary' : 'btn-primary'" :disabled="busy" @click="toggleCapture"><span v-if="capture.active" class="size-2 rounded-full bg-red-500"></span><Icon v-else name="search" :size="16" />{{ capture.active ? '停止偵測' : '開始偵測' }}</button>
        </div>
        <div v-if="capture.active" class="flex items-center justify-between gap-2 rounded-lg bg-primary-50 px-3 py-2 text-xs text-primary">
          <span>回網站執行查詢、新增等操作後，再開啟彈窗。</span><button class="shrink-0 font-semibold underline" @click="reloadWebsite">重新整理網站</button>
        </div>
        <div v-if="capture.records.length" class="space-y-2">
          <div class="flex items-center justify-between"><span class="label !mb-0">選擇已偵測的 API（{{ capture.records.length }}）</span><button class="text-xs text-slate-500 hover:text-danger" @click="captureCommand('clear')">清除</button></div>
          <div class="max-h-36 space-y-1 overflow-auto">
            <button v-for="record in capture.records" :key="record.id" type="button" class="flex w-full min-w-0 items-center gap-2 rounded-md border px-2.5 py-2 text-left" :class="selectedId === record.id ? 'border-blue-300 bg-primary-50' : 'border-slate-200 bg-white hover:bg-slate-50'" @click="selectedId = record.id">
              <span class="shrink-0 rounded bg-slate-100 px-1.5 py-1 font-mono text-[11px] font-bold text-slate-700">{{ record.method }}</span>
              <span class="min-w-0 flex-1"><span class="block truncate text-xs font-semibold" :title="record.origin + record.path">{{ record.path }}</span><span class="block text-[10px] text-slate-500">{{ captureOperationLabel(record) }} · {{ record.query.length + record.body.length }} 個請求欄位 · {{ (record.detailResponse || record.response)?.columns.length || 0 }} 個回應欄位</span><span v-if="record.query.length" class="block truncate text-[10px] text-slate-400">{{ record.query.slice(0, 5).map(field => field.segments[0]).join('、') }}</span></span>
              <span class="shrink-0 text-[11px]" :class="record.status >= 200 && record.status < 300 ? 'text-success' : 'text-warning'">{{ record.status || '—' }}</span>
            </button>
          </div>
          <template v-if="selectedCapture">
            <div class="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2 text-xs"><span class="font-semibold text-slate-500">自動辨識用途</span><span class="font-bold text-primary">{{ selectedCapture.method }} · {{ captureOperationLabel(selectedCapture) }}</span></div>
            <label v-if="workspace" class="block"><span class="label">匯入到頁面</span><select v-model="targetPageId" class="field"><option value="">新增頁面</option><option v-for="page in workspace.pages" :key="page.id" :value="page.id">{{ page.name }}（{{ page.path }}）</option></select></label>
            <div v-else class="text-xs text-slate-500">匯入後會建立目前網域的管理系統。</div>
            <fieldset v-if="workspace && targetPageId" class="space-y-1.5">
              <legend class="label">匯入方式</legend>
              <div class="grid grid-cols-2 gap-2">
                <label class="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold" :class="importMode === 'merge' ? 'border-blue-300 bg-primary-50 text-primary' : 'border-slate-200 bg-white text-slate-600'"><input v-model="importMode" type="radio" value="merge" name="importMode" /> 合併</label>
                <label class="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold" :class="importMode === 'replace' ? 'border-blue-300 bg-primary-50 text-primary' : 'border-slate-200 bg-white text-slate-600'"><input v-model="importMode" type="radio" value="replace" name="importMode" /> 取代</label>
              </div>
              <p class="muted">{{ importMode === 'merge' ? '保留既有設定並合併同一 API 的欄位。' : '本次偵測的欄位成為使用中的 API 設定。' }}</p>
            </fieldset>
            <button class="btn btn-primary w-full" :disabled="busy || !siteMatches" @click="importSelected"><Icon name="edit" :size="16" /> 匯入並設定欄位名稱</button>
          </template>
        </div>
        <p v-else class="muted rounded-md border border-dashed border-slate-200 p-3 text-center">{{ capture.active ? '等待網站發出 API 請求…' : '開始偵測後，操作網站以取得 API。' }}</p>
      </section>
      <div v-if="workspace" class="panel flex items-center gap-2 p-3">
        <div class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary"><Icon name="folder" :size="18" /></div>
        <div class="min-w-0 flex-1"><div class="truncate text-sm font-bold">{{ workspace.name }}</div><div class="truncate text-xs text-slate-500">{{ workspace.pages.length }} 個頁面 · {{ workspace.site }}</div></div>
        <button class="icon-btn" title="編輯系統" @click="designer(workspace)"><Icon name="edit" :size="16" /></button>
        <button class="btn btn-primary" :disabled="busy || !siteMatches || !site" @click="launch(workspace)"><Icon name="play" :size="16" /> 開啟</button>
      </div>
      <button v-else-if="!loading" class="btn btn-secondary w-full" :disabled="!site" @click="designer(null)"><Icon name="plus" :size="17" /> 建立管理系統</button>
      <section v-if="otherWorkspaces.length" class="space-y-2">
        <h2 class="text-xs font-bold text-slate-500">{{ workspace ? '其他管理系統' : '已建立的管理系統' }}</h2>
        <div v-for="app in otherWorkspaces" :key="app.id" class="panel flex items-center gap-2 p-3">
          <div class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500"><Icon name="folder" :size="17" /></div>
          <div class="min-w-0 flex-1"><div class="truncate text-sm font-bold">{{ app.name }}</div><div class="truncate text-xs text-slate-500">{{ app.pages.length }} 個頁面 · {{ app.site }}</div></div>
          <button class="icon-btn" :title="'編輯 ' + app.name" @click="designer(app)"><Icon name="edit" :size="16" /></button>
        </div>
      </section>
      <p v-if="!site && !loading" class="muted text-center">請在 HTTP 或 HTTPS 網頁開啟擴充功能。</p>
    </main>
  </div>
</template>
