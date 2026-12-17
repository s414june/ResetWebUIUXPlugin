<script setup>
import { computed, nextTick, onMounted, onBeforeUnmount, ref } from 'vue';
import { createAppConfig, createPage, findAppForSite, getApps, moveFieldById, normalizeOrigin, updateApps, upsertAppForSite, validateApp } from '../crud.js';
import { rememberFieldLabel, seedFieldLabels } from '../field-labels.js';
import { canIdentifyRow } from '../table.js';
import { captureOperation, captureOperationLabel, importCapture } from '../capture.js';
import { translateFieldName, translatePageFields } from '../translate.js';
import Brand from './Brand.vue';
import Icon from './Icon.vue';
import CrudView from './CrudView.vue';
import CrudInspector from './CrudInspector.vue';
import CapturePanel from './CapturePanel.vue';
import ColumnSettings from './ColumnSettings.vue';
import FieldEditor from './FieldEditor.vue';
const params = new URLSearchParams(location.search);
const requestedSite = normalizeOrigin(params.get('site') || '');
const apps = ref([]);
const draft = ref(createAppConfig(requestedSite));
const baseline = ref(JSON.stringify(draft.value));
const selectedIndex = ref(0);
const message = ref('');
const error = ref('');
const saving = ref(false);
const translating = ref(false);
const translationNotice = ref('');
const translationFailed = ref(false);
const fieldTranslationState = ref(null);
const initialInspectorTab = ref('page');
const capturedRecords = ref([]);
const extraCaptureId = ref('');
const sourceTabId = ref(Number(params.get('tab')) || null);
const previewField = ref(null);
const fieldDialog = ref(null);
let fieldTrigger = null;

const page = computed(() => draft.value.pages[selectedIndex.value]);
const responseColumns = computed(() => page.value.columns.filter(canIdentifyRow));
const fieldCollections = computed(() => ({ search: page.value.searchFields, table: page.value.columns, form: page.value.formFields }));
const editingField = computed(() => previewField.value
  ? fieldCollections.value[previewField.value.kind]?.find((field) => field.id === previewField.value.id) : null);
const dirty = computed(() => JSON.stringify(draft.value) !== baseline.value);
const saved = computed(() => apps.value.some((app) => app.id === draft.value.id));
const clone = (value) => JSON.parse(JSON.stringify(value));

function selectApp(app, force = false) {
  if (!force && (saving.value || translating.value)) return false;
  if (!force && dirty.value && !window.confirm('目前變更尚未儲存，確定離開嗎？')) return false;
  draft.value = clone(app);
  baseline.value = JSON.stringify(draft.value);
  selectedIndex.value = 0;
  capturedRecords.value = [];
  extraCaptureId.value = '';
  initialInspectorTab.value = 'page';
  error.value = '';
  message.value = '';
  translationNotice.value = '';
  fieldTranslationState.value = null;
  previewField.value = null;
  return true;
}
function setAppUrl(id) {
  params.delete('site');
  params.delete('import');
  params.set('id', id);
  history.replaceState(null, '', '?' + params.toString());
}
function switchApp(event) {
  const app = apps.value.find((item) => item.id === event.target.value);
  if (!app || !selectApp(app)) {
    event.target.value = saved.value ? draft.value.id : '';
    return;
  }
  sourceTabId.value = null;
  params.delete('tab');
  setAppUrl(app.id);
}
function setSourceTab(id) {
  sourceTabId.value = id;
  params.set('tab', String(id));
  history.replaceState(null, '', '?' + params.toString());
}
onMounted(async () => {
  window.addEventListener('beforeunload', preventUnload);
  try {
    apps.value = await getApps();
    if (params.has('import') && globalThis.chrome?.storage?.session) {
      const key = 'reset.import.' + params.get('import');
      const imported = (await chrome.storage.session.get(key))[key];
      if (imported) {
        const existing = findAppForSite(apps.value, imported.app.site);
        if (existing && existing.id !== imported.app.id) {
          selectApp(existing, true);
          error.value = '此網域已有管理系統，請從該網站的彈窗重新選擇匯入頁面。';
          return;
        }
        draft.value = imported.app;
        baseline.value = JSON.stringify(imported.original);
        selectedIndex.value = Math.max(0, imported.app.pages.findIndex((item) => item.id === imported.pageId));
        initialInspectorTab.value = imported.tabName;
        capturedRecords.value = imported.records || [imported.record].filter(Boolean);
        extraCaptureId.value = imported.record?.id || capturedRecords.value[0]?.id || '';
        sourceTabId.value = imported.tabId || sourceTabId.value;
        message.value = 'API 已匯入，請調整各欄位的顯示名稱後儲存。';
        void translateCurrentPage();
        return;
      }
    }
    const requestedId = params.get('id');
    const existing = requestedId
      ? apps.value.find((app) => app.id === requestedId)
      : requestedSite ? findAppForSite(apps.value, requestedSite) : apps.value[0];
    if (existing) selectApp(existing, true);
    else if (requestedId) error.value = '找不到指定的管理系統，請重新選擇。';
  } catch (err) { error.value = err.message; }
});
onBeforeUnmount(() => window.removeEventListener('beforeunload', preventUnload));
function preventUnload(event) {
  if (dirty.value) { event.preventDefault(); event.returnValue = ''; }
}
function importAnother({ record, mode }) {
  if (!record || translating.value || saving.value) return;
  const operation = captureOperation(record);
  importCapture(draft.value, page.value.id, record, { mode });
  initialInspectorTab.value = operation === 'list' ? (record.response?.columns.length ? 'table' : 'search') : ['delete', 'detail'].includes(operation) ? 'api' : 'form';
  message.value = '已' + (mode === 'merge' ? '合併' : '取代') + ' ' + captureOperationLabel(record) + ' API，可調整欄位名稱。';
  void translateCurrentPage();
}
async function translateCurrentPage() {
  if (translating.value || saving.value || !page.value) return;
  const app = draft.value;
  const selectedPage = page.value;
  translating.value = true;
  translationNotice.value = '';
  translationFailed.value = false;
  try {
    const count = await translatePageFields(app, selectedPage);
    if (draft.value === app && page.value === selectedPage) {
      translationNotice.value = count ? '已翻譯 ' + count + ' 個欄位名稱' : '';
    }
  } catch (err) {
    if (draft.value === app && page.value === selectedPage) {
      translationFailed.value = true;
      translationNotice.value = err.message;
    }
  } finally { translating.value = false; }
}
async function retranslateField(field) {
  if (translating.value || saving.value) return;
  translating.value = true;
  fieldTranslationState.value = { id: field.id, pending: true, message: '', failed: false };
  try {
    const translated = await translateFieldName(draft.value, field);
    fieldTranslationState.value = { id: field.id, pending: false, message: translated ? '已重新翻譯' : '', failed: false };
  } catch (err) {
    fieldTranslationState.value = { id: field.id, pending: false, message: err.message, failed: true };
  } finally { translating.value = false; }
}
function choosePage(index) {
  selectedIndex.value = index;
  initialInspectorTab.value = 'page';
  translationNotice.value = '';
  previewField.value = null;
}
async function openPreviewField({ kind, id }) {
  if (!fieldCollections.value[kind]?.some((field) => field.id === id)) return;
  fieldTrigger = document.activeElement;
  previewField.value = { kind, id };
  await nextTick();
  fieldDialog.value?.focus();
}
async function closePreviewField() {
  previewField.value = null;
  await nextTick();
  if (fieldTrigger?.isConnected) fieldTrigger.focus();
  fieldTrigger = null;
}
function reorderPreviewField({ kind, from, to }) {
  const fields = fieldCollections.value[kind];
  if (fields) moveFieldById(fields, from, to);
}
function addPage() {
  draft.value.pages.push(createPage(draft.value.pages));
  choosePage(draft.value.pages.length - 1);
}
function movePage(index, direction) {
  const selectedId = page.value.id;
  const [item] = draft.value.pages.splice(index, 1);
  draft.value.pages.splice(index + direction, 0, item);
  selectedIndex.value = draft.value.pages.findIndex((item) => item.id === selectedId);
}
function removePage(index) {
  if (draft.value.pages.length <= 1 || !window.confirm('確定移除此路由及頁面設定？')) return;
  const selectedId = page.value.id;
  draft.value.pages.splice(index, 1);
  const next = draft.value.pages.findIndex((item) => item.id === selectedId);
  selectedIndex.value = next === -1 ? Math.min(index, draft.value.pages.length - 1) : next;
}
async function save() {
  if (saving.value || translating.value) return;
  error.value = validateApp(draft.value);
  message.value = '';
  if (error.value) return;
  saving.value = true;
  try {
    seedFieldLabels(draft.value);
    const snapshot = JSON.stringify(draft.value);
    const app = JSON.parse(snapshot);
    app.site = normalizeOrigin(app.site);
    apps.value = await updateApps((latest) => upsertAppForSite(latest, app));
    if (JSON.stringify(draft.value) === snapshot) draft.value.site = app.site;
    baseline.value = JSON.stringify(app);
    if (params.has('import') && globalThis.chrome?.storage?.session) {
      await chrome.storage.session.remove('reset.import.' + params.get('import'));
    }
    setAppUrl(app.id);
    message.value = '管理系統已儲存';
  } catch (err) { error.value = err.message; }
  finally { saving.value = false; }
}
</script>
<template>
  <div class="min-h-screen bg-slate-50 text-slate-800 lg:flex lg:h-screen lg:flex-col lg:overflow-hidden">
    <header class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5 sm:px-6">
      <div class="flex items-center gap-5"><Brand /><div class="hidden h-8 w-px bg-slate-200 sm:block"></div><div class="hidden text-sm font-semibold text-slate-700 sm:block">CRUD 設計器</div></div>
      <div class="flex items-center gap-2.5">
        <span class="hidden text-xs text-slate-500 sm:inline-flex" aria-live="polite"><span v-if="dirty || !saved" class="mr-1.5 text-warning">●</span><span v-else class="mr-1.5 text-success">●</span>{{ dirty || !saved ? '尚未儲存' : '已儲存' }}</span>
        <button class="btn btn-primary" :disabled="saving || translating || !draft.site" @click="save"><Icon name="save" :size="16" /> {{ saving ? '儲存中…' : '儲存系統' }}</button>
      </div>
    </header>
    <div class="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[215px_minmax(0,1fr)_330px] xl:grid-cols-[235px_minmax(0,1fr)_350px]">
      <nav class="min-h-0 overflow-auto border-r border-slate-200 bg-white p-4">
        <div class="mb-5 flex items-center gap-2.5 rounded-lg bg-primary-50 px-3 py-3 text-primary"><Icon name="folder" :size="17" /><div class="min-w-0 flex-1"><div class="truncate text-sm font-semibold">{{ draft.name || '管理系統' }}</div><div class="text-[11px] opacity-70">{{ saved ? '管理系統' : '尚未儲存' }}</div></div></div>
        <label v-if="apps.length && (apps.length > 1 || !saved)" class="mb-5 block"><span class="label">切換管理系統</span>
          <select class="field !px-2 !py-2" :value="saved ? draft.id : ''" :disabled="saving || translating" @change="switchApp">
            <option v-if="!saved" value="" disabled>目前系統（尚未儲存）</option>
            <option v-for="app in apps" :key="app.id" :value="app.id">{{ app.name }}（{{ app.site }}）</option>
          </select>
        </label>
        <div class="mb-3 flex items-center justify-between"><h2 class="text-xs font-bold text-slate-600">頁面選單</h2><span class="text-xs text-slate-400">{{ draft.pages.length }} 個</span></div>
        <div class="space-y-2">
          <div v-for="(item, index) in draft.pages" :key="item.id" class="rounded-lg border" :class="selectedIndex === index ? 'border-blue-200 bg-primary-50' : 'border-slate-200 bg-white hover:border-slate-300'">
            <button class="flex w-full min-w-0 items-center gap-2.5 px-2.5 py-3 text-left" @click="choosePage(index)">
              <span class="flex size-8 shrink-0 items-center justify-center rounded-md" :class="selectedIndex === index ? 'bg-primary text-white' : 'bg-slate-100 text-slate-500'"><Icon name="table" :size="17" /></span>
              <span class="min-w-0 flex-1"><span class="block truncate text-xs font-bold" :class="selectedIndex === index ? 'text-primary' : 'text-slate-700'">{{ item.name || '未命名頁面' }}</span><span class="mt-0.5 block truncate text-[11px] text-slate-500">{{ item.path }}</span></span>
              <Icon name="chevron" :size="15" class="shrink-0 text-slate-400" />
            </button>
            <div v-if="selectedIndex === index" class="flex justify-end gap-0.5 border-t border-blue-100 px-2 py-0.5">
              <button class="icon-btn !size-6" :disabled="index === 0" title="向上移動路由" @click="movePage(index, -1)"><Icon name="up" :size="15" /></button>
              <button class="icon-btn !size-6" :disabled="index === draft.pages.length - 1" title="向下移動路由" @click="movePage(index, 1)"><Icon name="down" :size="15" /></button>
              <button class="icon-btn !size-6 hover:text-danger" :disabled="draft.pages.length === 1" title="移除路由" @click="removePage(index)"><Icon name="trash" :size="15" /></button>
            </div>
          </div>
        </div>
        <button class="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 py-3 text-xs font-semibold text-slate-600 hover:border-blue-300 hover:bg-primary-50 hover:text-primary" @click="addPage"><Icon name="plus" :size="16" /> 新增頁面</button>
      </nav>
      <main class="min-w-0 overflow-auto p-4 sm:p-6">
        <div class="mx-auto max-w-[1200px]">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h1 class="text-xl font-bold tracking-tight text-slate-900">設計管理系統</h1><p class="mt-1 text-xs text-slate-500">自訂各頁面的欄位、路由與 API。</p></div><span class="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-500"><span class="size-1.5 rounded-full bg-success"></span> 即時預覽</span></div>
          <div class="panel mb-5 p-4">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label><span class="label">管理系統名稱</span><input v-model="draft.name" class="field" placeholder="例如：員工管理系統" /></label>
              <label><span class="label">目標網站（自動偵測）</span><input :value="draft.site" class="field !bg-slate-50 text-slate-600" readonly placeholder="請從目標網站開啟 Reset" /></label>
            </div>
          </div>
          <CapturePanel v-if="draft.site" :key="draft.site" :site="draft.site" :source-tab-id="sourceTabId" :initial-records="capturedRecords" :initial-selected-id="extraCaptureId" :busy="saving || translating" @source-tab="setSourceTab" @import="importAnother" />
          <div v-if="message" role="status" class="mb-4 flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-success"><Icon name="check" :size="16" />{{ message }}</div>
          <div v-if="error" role="alert" class="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-danger">{{ error }}</div>
          <div v-if="translationNotice" role="status" class="mb-4 rounded-lg border p-3 text-sm" :class="translationFailed ? 'border-amber-200 bg-amber-50 text-warning' : 'border-green-200 bg-green-50 text-success'">{{ translationNotice }}</div>
          <div class="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 shadow-sm">
            <div class="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3"><div class="flex items-center gap-2 text-sm font-bold text-slate-700"><Icon name="route" :size="17" class="text-primary" /><span class="font-mono">{{ page.path }}</span></div><span class="text-xs font-semibold text-slate-500">{{ page.previewRows?.length ? `本次擷取資料（${page.previewRows.length} 筆）` : '尚無擷取資料' }}</span></div>
            <CrudView :key="page.id" :page="page" :pages="draft.pages" :site="normalizeOrigin(draft.site)" preview @configure-field="openPreviewField" @reorder-field="reorderPreviewField" />
          </div>
          <p class="mt-3 flex items-center gap-1.5 text-xs leading-relaxed text-slate-500"><Icon name="info" :size="15" class="shrink-0" /> 儲存後從原網站的擴充功能開啟新分頁，即可呼叫實際 API。</p>
        </div>
      </main>
      <CrudInspector :key="page.id" :app="draft" :page="page" :initial-tab="initialInspectorTab" :translation-busy="saving || translating" :translation-state="fieldTranslationState" @translate="retranslateField" />
    </div>
    <Teleport to="body">
      <div v-if="editingField" class="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4" @click.self="closePreviewField" @keydown.esc.stop.prevent="closePreviewField">
        <section ref="fieldDialog" tabindex="-1" role="dialog" aria-modal="true" aria-label="編輯欄位設定" class="flex max-h-[85vh] w-full max-w-sm flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl outline-none">
          <header class="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
            <div class="min-w-0"><h2 class="text-sm font-bold text-slate-900">編輯欄位</h2><div class="truncate text-xs text-slate-500">{{ editingField.label }}</div></div>
            <button type="button" class="icon-btn" title="關閉欄位設定" @click="closePreviewField"><Icon name="close" /></button>
          </header>
          <div class="min-h-0 overflow-auto p-4">
            <ColumnSettings v-if="previewField.kind === 'table'" :column="editingField" :pages="draft.pages" :page-id="page.id" :translation-busy="saving || translating" :translation-state="fieldTranslationState" @rename="rememberFieldLabel(draft, $event)" @translate="retranslateField" />
            <FieldEditor v-else :key="editingField.id" :fields="[editingField]" :edit-fields="previewField.kind === 'form'" :response-columns="responseColumns" :translation-busy="saving || translating" :translation-state="fieldTranslationState" single @rename="rememberFieldLabel(draft, $event)" @translate="retranslateField" />
          </div>
          <footer class="flex justify-end border-t border-slate-200 px-4 py-3"><button type="button" class="btn btn-primary" @click="closePreviewField">完成</button></footer>
        </section>
      </div>
    </Teleport>
  </div>
</template>
