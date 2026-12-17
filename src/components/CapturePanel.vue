<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { captureOperationLabel } from '../capture.js';
import { normalizeOrigin } from '../crud.js';
import { hostPattern } from '../replay.js';
import CaptureDetails from './CaptureDetails.vue';
import Icon from './Icon.vue';

const props = defineProps({
  site: String, sourceTabId: Number, initialRecords: { type: Array, default: () => [] },
  initialSelectedId: String, busy: Boolean,
});
const emit = defineEmits(['import', 'source-tab']);
const records = ref(props.initialRecords || []);
const selectedId = ref(props.initialSelectedId || records.value[0]?.id || '');
const selected = computed(() => records.value.find((record) => record.id === selectedId.value));
const mode = ref('merge');
const active = ref(false);
const working = ref(false);
const error = ref('');
const sourceTab = ref(null);
const extension = Boolean(globalThis.chrome?.tabs?.query);
let timer;
let disposed = false;
let requestSequence = 0;

watch(selectedId, () => { mode.value = 'merge'; });

function setRecords(items) {
  records.value = items;
  if (!items.some((item) => item.id === selectedId.value)) selectedId.value = items[0]?.id || '';
}

async function findSource(preferredId) {
  if (!extension || !props.site) return null;
  if (preferredId) {
    try {
      const tab = await chrome.tabs.get(preferredId);
      if (normalizeOrigin(tab.url) === props.site) return tab;
    } catch { /* The source tab may have closed. */ }
  }
  const tabs = await chrome.tabs.query({ url: hostPattern(new URL(props.site)) });
  return tabs.filter((tab) => normalizeOrigin(tab.url) === props.site)
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0] || null;
}

async function command(action, quiet = false) {
  if (!sourceTab.value) return;
  const tabId = sourceTab.value.id;
  const sequence = ++requestSequence;
  try {
    const response = await chrome.runtime.sendMessage({ type: 'reset:capture:' + action, tabId, site: props.site });
    if (!response?.ok) throw new Error(response?.error || '無法使用 API 偵測');
    if (disposed || sourceTab.value?.id !== tabId || sequence !== requestSequence) return;
    active.value = response.state.active;
    setRecords(response.state.records || []);
  } catch (err) {
    if (!quiet) error.value = err.message;
  }
}

function bindTab(tab) {
  if (disposed) return;
  if (sourceTab.value?.id !== tab?.id) active.value = false;
  sourceTab.value = tab;
  if (tab?.id) emit('source-tab', tab.id);
  clearInterval(timer);
  if (tab?.id) {
    void command('get', true);
    timer = setInterval(() => { if (!working.value) void command('get', true); }, 1000);
  }
}

onMounted(async () => {
  if (!extension) return;
  try { bindTab(await findSource(props.sourceTabId)); }
  catch (err) { error.value = err.message; }
});
onBeforeUnmount(() => {
  disposed = true;
  clearInterval(timer);
});

async function toggleCapture() {
  if (working.value) return;
  working.value = true;
  error.value = '';
  try {
    const needsPermission = (!sourceTab.value || normalizeOrigin(sourceTab.value.url) !== props.site) && chrome.permissions?.request;
    if (needsPermission) {
      await chrome.permissions.request({ origins: [hostPattern(new URL(props.site))] });
    }
    let tab = await findSource(sourceTab.value?.id || props.sourceTabId);
    if (!tab && !needsPermission && chrome.permissions?.request) {
      await chrome.permissions.request({ origins: [hostPattern(new URL(props.site))] });
      tab = await findSource(sourceTab.value?.id || props.sourceTabId);
    }
    if (!tab) throw new Error('請先開啟原網站，再開始偵測。');
    if (sourceTab.value?.id !== tab.id) bindTab(tab);
    await command(active.value ? 'stop' : 'start');
  } catch (err) { error.value = err.message; }
  finally { working.value = false; }
}
async function openSource() {
  error.value = '';
  try {
    const tab = await findSource(sourceTab.value?.id || props.sourceTabId);
    if (tab) {
      bindTab(tab);
      await chrome.tabs.update(tab.id, { active: true });
      if (tab.windowId) await chrome.windows.update(tab.windowId, { focused: true });
    } else {
      const created = await chrome.tabs.create({ url: props.site });
      sourceTab.value = created;
      if (created.id) emit('source-tab', created.id);
    }
  } catch (err) { error.value = err.message; }
}
async function clearRecords() {
  if (working.value) return;
  working.value = true;
  error.value = '';
  try {
    if (sourceTab.value) await command('clear');
    else setRecords([]);
  } finally { working.value = false; }
}
function importSelected() {
  if (!selected.value || props.busy) return;
  emit('import', { record: selected.value, mode: mode.value });
  mode.value = 'merge';
}
</script>
<template>
  <section class="panel mb-4 space-y-3 p-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2"><Icon name="search" :size="18" class="text-primary" /><h2 class="text-sm font-bold text-slate-800">API 自動偵測</h2><span class="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{{ records.length }} 個</span></div>
      <div v-if="extension" class="flex flex-wrap items-center gap-2">
        <button type="button" class="btn btn-secondary !px-3 !py-2" @click="openSource"><Icon name="globe" :size="15" /> 原網站</button>
        <button type="button" class="btn !px-3 !py-2" :class="active ? 'btn-secondary' : 'btn-primary'" :disabled="working" @click="toggleCapture">
          <span v-if="active" class="size-2 rounded-full bg-red-500"></span>{{ active ? '停止偵測' : '開始偵測' }}
        </button>
      </div>
    </div>
    <div v-if="active" class="rounded-md bg-primary-50 px-3 py-2 text-xs text-primary">偵測中 · 回到原網站執行操作即可擷取。</div>
    <div v-if="error" role="alert" class="rounded-md bg-red-50 p-2 text-xs text-danger">{{ error }}</div>
    <template v-if="records.length">
      <div class="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <label class="min-w-0"><span class="label">選擇 API</span><select v-model="selectedId" class="field font-mono text-xs"><option v-for="record in records" :key="record.id" :value="record.id">{{ record.method }} {{ record.path }}{{ record.query?.length ? ' ? ' + record.query.slice(0, 5).map(field => field.segments[0]).join('、') : '' }} · {{ record.status || '—' }}</option></select></label>
        <label><span class="label">匯入方式</span><select v-model="mode" class="field"><option value="merge">合併</option><option value="replace">取代</option></select></label>
        <button type="button" class="btn btn-primary" :disabled="!selected || busy" @click="importSelected">匯入目前頁面</button>
      </div>
      <div class="flex items-center justify-between">
        <span v-if="selected" class="text-xs font-semibold text-primary">{{ captureOperationLabel(selected) }}</span>
        <button type="button" class="text-xs text-slate-500 hover:text-danger" :disabled="working" @click="clearRecords">清除</button>
      </div>
      <details v-if="selected" :key="selected.id" open class="space-y-2">
        <summary class="cursor-pointer text-xs font-semibold text-slate-600">要求與回應詳細資料</summary>
        <CaptureDetails :record="selected" />
      </details>
    </template>
    <p v-else class="rounded-lg border border-dashed border-slate-200 p-3 text-center text-xs text-slate-500">等待網站發出 API 請求。</p>
  </section>
</template>
