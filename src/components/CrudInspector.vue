<script setup>
import { computed, ref, watch } from 'vue';
import { rememberFieldLabel } from '../field-labels.js';
import { canIdentifyRow, isPriorityColumn } from '../table.js';
import { OPERATIONS } from '../crud.js';
import { setRowKey } from '../capture.js';
import Icon from './Icon.vue';
import FieldEditor from './FieldEditor.vue';
import FieldTranslation from './FieldTranslation.vue';
const props = defineProps({ app: Object, page: Object, initialTab: { type: String, default: 'page' }, translationBusy: Boolean, translationState: Object });
const emit = defineEmits(['translate']);
const tab = ref(props.initialTab);
const rowKeyColumns = computed(() => props.page.columns.filter(canIdentifyRow));
watch(() => props.initialTab, (value) => { tab.value = value; });
const operation = ref('list');
const operations = computed(() => OPERATIONS.filter(([key]) => key !== 'detail' || props.page.apis.detail?.enabled || props.page.apis.detail?.captured));
const api = computed(() => props.page.apis[operation.value]);
const tabs = [
  ['page', '頁面'], ['search', '查詢'], ['table', '表格'], ['form', '表單'], ['api', 'API'],
];
function moveColumn(index, direction) {
  const [column] = props.page.columns.splice(index, 1);
  props.page.columns.splice(index + direction, 0, column);
}
</script>
<template>
  <aside class="flex min-h-0 min-w-0 flex-col border-l border-slate-200 bg-white">
    <div class="shrink-0 border-b border-slate-200 px-4 pt-4">
      <div class="mb-4 flex items-center gap-2"><Icon name="settings" :size="19" class="text-slate-500" /><h2 class="text-sm font-bold text-slate-900">CRUD 頁面設定</h2></div>
      <div class="flex justify-between gap-1">
        <button v-for="[id, label] in tabs" :key="id" class="border-b-2 px-2 pb-3 text-sm font-semibold" :class="tab === id ? 'border-primary text-primary' : 'border-transparent text-slate-500 hover:text-slate-800'" @click="tab = id">{{ label }}</button>
      </div>
    </div>
    <div class="min-h-0 flex-1 space-y-4 overflow-auto p-4">
      <div v-if="tab === 'page'" class="space-y-4">
        <label class="block"><span class="label">頁面與選單名稱</span><input v-model="page.name" class="field" placeholder="例如：員工資料" /></label>
        <div class="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">自動頁面編號 <span class="float-right font-semibold text-slate-700">{{ page.path }}</span></div>
        <label v-if="page.columns.length" class="block"><span class="label">辨識每筆資料的欄位</span><select :value="page.rowKey" class="field" @change="setRowKey(page, $event.target.value)"><option v-if="!rowKeyColumns.some(column => column.key === page.rowKey)" :value="page.rowKey">{{ page.rowKey }}</option><option v-for="column in rowKeyColumns" :key="column.id" :value="column.key">{{ column.label }}（{{ column.key }}）</option></select></label>
        <div class="space-y-2 border-t border-slate-200 pt-4">
          <h3 class="text-sm font-bold">已匯入的 API</h3>
          <div v-for="[key, label] in operations" :key="key" class="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm"><span><span class="mr-2 font-mono text-xs text-slate-500">{{ page.apis[key].method }}</span>{{ label }}</span><span class="text-xs" :class="page.apis[key].enabled ? 'text-success' : 'text-slate-400'">{{ page.apis[key].enabled ? '已設定' : '未設定' }}</span></div>
        </div>
      </div>
      <FieldEditor v-else-if="tab === 'search'" :fields="page.searchFields" :translation-busy="translationBusy" :translation-state="translationState" @rename="rememberFieldLabel(app, $event)" @translate="emit('translate', $event)" />
      <FieldEditor v-else-if="tab === 'form'" :fields="page.formFields" :response-columns="rowKeyColumns" :translation-busy="translationBusy" :translation-state="translationState" edit-fields @rename="rememberFieldLabel(app, $event)" @translate="emit('translate', $event)" />
      <div v-else-if="tab === 'table'" class="space-y-3">
        <div class="flex items-center justify-between gap-2"><h3 class="text-sm font-bold">表格欄位 <span class="text-xs font-normal text-slate-400">{{ page.columns.length }}</span></h3><span class="rounded-full bg-primary-50 px-2 py-1 text-[11px] font-semibold text-primary">API 匯入</span></div>
        <div v-if="!page.columns.length" class="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">匯入查詢 API 後會依 Response 自動產生表格欄位。</div>
        <div v-for="(column, index) in page.columns" :key="column.id" class="space-y-2 rounded-lg border border-slate-200 p-3" :class="column.hidden || column.apiInactive ? 'bg-slate-100' : 'bg-slate-50'">
          <div class="flex items-center justify-between gap-1"><span class="truncate text-xs font-bold text-slate-700">{{ column.label || '欄位 ' + (index + 1) }}</span>
            <div class="flex shrink-0">
              <button class="icon-btn !size-6" title="向上移動" :disabled="index === 0" @click="moveColumn(index, -1)"><Icon name="up" :size="15" /></button>
              <button class="icon-btn !size-6" title="向下移動" :disabled="index === page.columns.length - 1" @click="moveColumn(index, 1)"><Icon name="down" :size="15" /></button>
            </div>
          </div>
          <label class="flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">隱藏欄位<input v-model="column.hidden" type="checkbox" class="size-4" /></label>
          <label class="block"><span class="label">顯示名稱</span><input v-model="column.label" class="field !py-1.5" @change="rememberFieldLabel(app, column)" /></label>
          <div v-if="column.apiInactive" class="text-xs text-slate-500">目前 API 未使用</div>
          <div class="text-[11px] text-slate-500">API 欄位 <span class="font-mono">{{ column.key }}</span></div>
          <label class="flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs">
            <div><span class="block font-semibold text-slate-700">優先查看</span><span class="mt-0.5 block text-[11px] text-slate-500">{{ isPriorityColumn(column) ? '直接顯示於主表格' : '顯示於展開的詳細資料' }}</span></div>
            <input type="checkbox" :checked="isPriorityColumn(column)" :disabled="column.hidden" class="size-4 shrink-0" @change="column.priority = $event.target.checked" />
          </label>
          <details class="text-xs">
            <summary class="cursor-pointer font-semibold text-slate-500">進階設定</summary>
            <FieldTranslation :field="column" :busy="translationBusy" :state="translationState" @translate="emit('translate', $event)" />
            <label class="mt-2 flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">顯示民國年<input v-model="column.rocYear" type="checkbox" class="size-4" /></label>
          </details>
        </div>
      </div>
      <div v-else class="space-y-4">
        <div class="grid grid-cols-2 gap-2">
          <button v-for="[key, label] in operations" :key="key" class="rounded-lg border px-2 py-2 text-xs font-semibold" :class="operation === key ? 'border-blue-200 bg-primary-50 text-primary' : 'border-slate-200 text-slate-600 hover:bg-slate-50'" @click="operation = key">{{ page.apis[key].method }} · {{ label }}<span class="ml-1 text-[10px]" :class="page.apis[key].enabled ? 'text-success' : 'text-slate-400'">●</span></button>
        </div>
        <label class="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm font-semibold">啟用此操作<input v-model="api.enabled" type="checkbox" class="size-4" /></label>
        <div v-if="api.captured" class="rounded-lg border border-blue-100 bg-primary-50 p-3 text-xs text-primary"><div class="font-bold">已自動匯入 API</div><div class="mt-1 break-all font-mono">{{ api.method }} {{ api.url }}</div><p class="mt-1 text-slate-600">已自動對應請求欄位及憑證設定。</p></div>
        <details v-if="api.enabled" class="space-y-4 rounded-lg border border-slate-200 p-3" :open="!api.captured || api.unsupportedBody">
          <summary class="cursor-pointer text-sm font-semibold text-slate-700">進階 API 設定</summary>
          <div class="rounded-md bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600">HTTP Method <span class="float-right font-mono text-primary">{{ api.method }}</span></div>
          <label class="block"><span class="label">API URL</span><input v-model="api.url" class="field font-mono" placeholder="/api/employees" /><span class="muted mt-1 block">支援完整網址或相對路徑。</span></label>
          <label v-if="operation === 'list' && api.method === 'GET'" class="flex items-center gap-2 text-xs text-slate-600"><input v-model="api.autoQuery" type="checkbox" /> 自動將查詢欄位加入 URL Query</label>
          <label class="block"><span class="label">Credentials</span><select v-model="api.credentials" class="field" @change="api.credentialCaptured = true"><option value="include">include · 攜帶可用 Cookie</option><option value="same-origin">same-origin · 同源 Cookie</option><option value="omit">omit · 不攜帶 Cookie</option></select></label>
          <div v-if="api.headerNames?.length" class="rounded-lg bg-primary-50 p-3 text-xs leading-5 text-slate-600">已偵測的應用程式標頭<br/><span class="font-mono break-all">{{ api.headerNames.join(', ') }}</span><br/>認證值僅在原網站分頁工作階段使用。</div>
          <label class="block"><span class="label">Request Headers（JSON）</span><textarea v-model="api.headers" class="field font-mono text-xs" rows="3" spellcheck="false" /></label>
          <label v-if="api.method !== 'GET'" class="block"><span class="label">請求格式</span><select v-model="api.bodyFormat" class="field" @change="api.unsupportedBody = false"><option value="json">JSON</option><option value="form">一般表單</option></select></label>
          <div v-if="api.unsupportedBody" class="rounded-lg bg-amber-50 p-3 text-xs text-warning">原始請求格式無法自動匯入，請設定請求格式與內容。</div>
          <label v-if="api.method !== 'GET'" class="block"><span class="label">Request Body（JSON）</span><textarea v-model="api.body" @input="api.unsupportedBody = false" class="field font-mono text-xs" rows="4" spellcheck="false" placeholder="留空使用預設資料" /><span class="muted mt-1 block">{{ operation === 'delete' ? '留空時不傳送 Body。' : operation === 'replace' ? 'PUT 會傳送完整資料。' : operation === 'update' ? 'PATCH 只傳送已變更的表單值。' : '留空時自動傳送表單欄位與值。' }}</span></label>
          <label v-if="['list', 'detail'].includes(operation)" class="block"><span class="label">{{ operation === 'detail' ? '回應明細路徑' : '回應資料陣列路徑' }}</span><input v-model.trim="api.responsePath" class="field font-mono" placeholder="data.items" /><span class="muted mt-1 block">回應本身是陣列時留空。</span></label>
          <div class="rounded-lg border border-blue-100 bg-primary-50 p-3 text-xs leading-6 text-slate-600"><div class="font-bold text-primary">變數引用</div><div class="mt-1 space-y-1 break-all font-mono text-[11px]"><div v-pre>{{form.name}}</div><div v-pre>{{search.keyword}}</div><div v-pre>{{row.id}}</div></div><p class="mt-2">可在 URL、Headers 或 Body 中引用表單、查詢條件或原始資料列。JSON 變數請加雙引號。</p></div>
        </details>
        <p v-else class="muted">可在原網站的 Reset 彈窗偵測 API 並自動匯入，或啟用本操作手動設定。</p>
      </div>
    </div>
  </aside>
</template>
