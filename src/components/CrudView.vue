<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { changedFormValues, extractRows, fieldsForOperation, formForApi, fullUpdatePayload, hasFilledValue, initialValues, mutationFormForApi, readPath, searchFieldsForApi } from '../crud.js';
import FormFields from './FormFields.vue';
import DataTable from './DataTable.vue';
import Icon from './Icon.vue';
import { detailJumpRecord, detailJumpRequest, jumpSearchValues } from '../jumps.js';

const props = defineProps({ page: Object, pages: { type: Array, default: () => [] }, site: String, requester: Function, preview: Boolean, jumpContext: Object });
const emit = defineEmits(['configure-field', 'reorder-field', 'jump']);
const searchFields = computed(() => searchFieldsForApi(props.page));
const search = ref(jumpSearchValues(props.page, searchFields.value, props.jumpContext));
const detailJump = ref(detailJumpRequest(props.page, props.jumpContext));
const editValues = ref({});
const originalValues = ref({});
const rows = ref([]);
const loading = ref(false);
const saving = ref(false);
const loadingDetail = ref(false);
const detailFailed = ref(false);
const listError = ref('');
const dialogError = ref('');
const notice = ref('');
const dialog = ref('');
const currentRow = ref(null);
const pageSize = ref(10);
const currentPage = ref(1);
const count = computed(() => rows.value.length);
const pageCount = computed(() => Math.max(1, Math.ceil(count.value / pageSize.value)));
const visibleRows = computed(() => rows.value.slice((currentPage.value - 1) * pageSize.value, currentPage.value * pageSize.value));
const first = computed(() => count.value ? (currentPage.value - 1) * pageSize.value + 1 : 0);
const last = computed(() => Math.min(currentPage.value * pageSize.value, count.value));
const busy = computed(() => loading.value || saving.value || loadingDetail.value);
const activeFields = computed(() => dialog.value === 'delete' ? [] : fieldsForOperation(props.page, dialog.value));
const dialogTitle = computed(() => ({ create: '新增資料', replace: '完整修改資料', update: '部分修改資料', delete: '確認刪除' })[dialog.value]);

function previewRows() {
  return Array.isArray(props.page.previewRows) ? props.page.previewRows : [];
}

function context(form, row) {
  return { form, search: formForApi(searchFields.value, search.value), row: row || {}, site: { origin: props.site } };
}

function missingRequired(fields, values, original) {
  return fields.find((field) => (!field.hidden || field.readOnly) && field.required && !hasFilledValue(values[field.key])
    && (field.requiredSource === 'manual' || !original || hasFilledValue(original[field.key])));
}

async function load({ preserveNotice = false } = {}) {
  if (loading.value) return;
  listError.value = '';
  if (!preserveNotice) notice.value = '';
  if (props.preview) { rows.value = previewRows(); currentPage.value = 1; return; }
  if (detailJump.value) {
    loading.value = true;
    try {
      const api = props.page.apis.detail;
      const result = await props.requester(api, context({}, detailJump.value.row), undefined);
      rows.value = [detailJumpRecord(api, result, detailJump.value)];
      currentPage.value = 1;
    } catch (err) { listError.value = err.message; }
    finally { loading.value = false; }
    return;
  }
  const missing = missingRequired(searchFields.value, search.value);
  if (missing) { listError.value = '請填寫「' + missing.label + '」'; return; }
  if (!props.page.apis.list.enabled) return;
  loading.value = true;
  try {
    const form = formForApi(searchFields.value, search.value);
    const result = await props.requester(props.page.apis.list, context(form), props.page.apis.list.method === 'GET' ? undefined : form);
    rows.value = extractRows(props.page.apis.list, result);
    currentPage.value = 1;
  } catch (err) { listError.value = err.message; }
  finally { loading.value = false; }
}

function resetSearch() {
  search.value = initialValues(searchFields.value);
  queryList();
}
function queryList() {
  if (loading.value) return;
  detailJump.value = null;
  load();
}
async function openDialog(mode, row = null) {
  dialogError.value = '';
  detailFailed.value = false;
  if (row && readPath(row, props.page.rowKey) == null) {
    listError.value = '資料列缺少識別欄位 ' + props.page.rowKey;
    return;
  }
  currentRow.value = row;
  dialog.value = mode;
  const detail = props.page.apis.detail;
  if (!props.preview && detail?.enabled && ['replace', 'update'].includes(mode)) {
    loadingDetail.value = true;
    try {
      const result = await props.requester(detail, context({}, row), undefined);
      const record = readPath(result.data, detail.responsePath);
      if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('明細 API 沒有回傳資料');
      const identity = readPath(record, props.page.rowKey);
      if (identity != null && String(identity) !== String(readPath(row, props.page.rowKey))) throw new Error('明細 API 回傳的資料識別值不符');
      currentRow.value = { ...row, ...record };
    } catch (err) {
      dialogError.value = '無法取得修改所需的詳細資料。\n' + err.message;
      detailFailed.value = true;
    } finally { loadingDetail.value = false; }
  }
  editValues.value = initialValues(activeFields.value, currentRow.value);
  originalValues.value = JSON.parse(JSON.stringify(editValues.value));
}
function closeDialog() {
  if (!saving.value && !loadingDetail.value) { dialog.value = ''; dialogError.value = ''; }
}
function configureField(kind, id) {
  if (props.preview) emit('configure-field', { kind, id });
}
function reorderField(kind, order) {
  if (props.preview) emit('reorder-field', { kind, ...order });
}
function jumpTo(choice) {
  if (props.preview) notice.value = '預覽：跳轉至 ' + choice.label;
  else emit('jump', choice);
}
async function mutate() {
  if (saving.value || loadingDetail.value || detailFailed.value) return;
  const operation = dialog.value;
  dialogError.value = '';
  if (operation !== 'delete') {
    const missing = missingRequired(activeFields.value, editValues.value, ['update', 'replace'].includes(operation) ? originalValues.value : null);
    if (missing) {
      dialogError.value = missing.readOnly ? '「' + missing.label + '」不可修改且目前沒有值，請確認欄位預設值或原始資料。' : '請填寫「' + missing.label + '」';
      return;
    }
  }
  const labels = { create: '新增', replace: '完整修改', update: '部分修改', delete: '刪除' };
  if (props.preview) {
    dialog.value = '';
    notice.value = '預覽：' + labels[operation] + '操作';
    return;
  }
  saving.value = true;
  try {
    const api = props.page.apis[operation];
    const form = operation === 'delete' ? {} : mutationFormForApi(
      activeFields.value, editValues.value, currentRow.value, originalValues.value, { fullUpdate: api.method === 'PUT' },
    );
    const requestContext = context(form, currentRow.value);
    let body = operation === 'delete' ? undefined : form;
    if (api.method === 'PATCH') {
      const original = mutationFormForApi(activeFields.value, originalValues.value, currentRow.value, originalValues.value);
      requestContext.changedForm = changedFormValues(original, form);
      if (!Object.keys(requestContext.changedForm).length) {
        dialogError.value = '沒有變更的欄位，請先修改資料。';
        return;
      }
      body = requestContext.changedForm;
    } else if (api.method === 'PUT') {
      body = fullUpdatePayload(currentRow.value, activeFields.value, form);
    }
    await props.requester(api, requestContext, body);
    dialog.value = '';
    notice.value = labels[operation] + '成功';
    if (operation === 'delete' && detailJump.value) {
      detailJump.value = null;
      rows.value = [];
    }
    await load({ preserveNotice: true });
  } catch (err) { dialogError.value = err.message; }
  finally { saving.value = false; }
}
watch(pageSize, () => currentPage.value = 1);
watch(() => props.page.previewRows, () => { if (props.preview) { rows.value = previewRows(); currentPage.value = 1; } });
watch(() => JSON.stringify(searchFields.value), () => { if (props.preview) search.value = initialValues(searchFields.value); });
watch(() => props.preview ? JSON.stringify(activeFields.value.map((field) => ({
  id: field.id, type: field.type, dataPath: field.dataPath, defaultValue: field.defaultValue, readOnly: field.readOnly,
})).sort((a, b) => String(a.id).localeCompare(String(b.id)))) : '', () => {
  if (props.preview && dialog.value && dialog.value !== 'delete') {
    editValues.value = initialValues(activeFields.value, currentRow.value);
    originalValues.value = JSON.parse(JSON.stringify(editValues.value));
  }
});
onMounted(() => load());
</script>
<template>
  <div class="space-y-5" :class="preview ? 'p-4' : 'p-4 sm:p-6 lg:p-8'">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0">
        <h1 class="truncate text-2xl font-bold tracking-tight text-slate-900">{{ page.name }}</h1>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button v-if="preview && !rows.length && page.apis.replace.enabled" class="btn btn-secondary" @click="openDialog('replace')"><Icon name="edit" :size="16" /> 完整修改預覽</button>
        <button v-if="preview && !rows.length && page.apis.update.enabled" class="btn btn-secondary" @click="openDialog('update')"><Icon name="edit" :size="16" /> 部分修改預覽</button>
        <button v-if="page.apis.create.enabled" class="btn btn-primary" :disabled="busy" @click="openDialog('create')"><Icon name="plus" :size="18" /> 新增資料</button>
      </div>
    </div>
    <form v-if="page.apis.list.enabled || preview" class="panel p-4 sm:p-5" @submit.prevent="queryList">
      <div class="mb-4 flex items-center gap-2"><Icon name="search" :size="18" class="text-primary" /><h2 class="font-bold text-slate-800">查詢條件</h2></div>
      <FormFields :fields="searchFields" :values="search" :disabled="busy" :preview="preview" search @change="(key, value) => search[key] = value" @configure-field="configureField('search', $event)" @reorder-field="reorderField('search', $event)" />
      <div class="mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="resetSearch"><Icon name="refresh" :size="15" /> 重設條件</button>
        <button type="submit" class="btn btn-primary" :disabled="busy"><Icon name="search" :size="16" /> {{ loading ? '查詢中…' : '查詢' }}</button>
      </div>
    </form>
    <div v-if="listError" role="alert" class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm whitespace-pre-wrap break-words text-danger">{{ listError }}</div>
    <div v-if="notice" role="status" class="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-success"><Icon name="check" :size="17" /> {{ notice }}</div>
    <section class="panel overflow-hidden">
      <div class="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div class="flex items-center gap-2"><Icon name="table" class="text-slate-500" :size="18" /><h2 class="font-bold">資料列表</h2><span class="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{{ count }} 筆</span></div>
        <button v-if="page.apis.list.enabled || detailJump || preview" class="btn btn-ghost !px-2 !py-1.5" :disabled="busy" @click="() => load()"><Icon name="refresh" :size="16" /> 重新整理</button>
      </div>
      <DataTable :columns="page.columns" :rows="visibleRows" :pages="pages" :editable="page.apis.update.enabled" :replaceable="page.apis.replace.enabled" :deletable="page.apis.delete.enabled" :disabled="busy" :preview="preview" :empty-message="loading ? '載入中…' : !page.columns.length ? '尚未匯入表格欄位' : preview ? '本次偵測沒有回傳可預覽的資料' : !page.apis.list.enabled && !detailJump ? '尚未設定查詢 API' : '查無資料'" @edit="openDialog('update', $event)" @replace="openDialog('replace', $event)" @delete="openDialog('delete', $event)" @configure-field="configureField('table', $event)" @reorder-field="reorderField('table', $event)" @jump="jumpTo" />
      <div class="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs text-slate-500">
        <label class="flex items-center gap-2">每頁筆數<select v-model.number="pageSize" class="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-slate-700"><option :value="10">10</option><option :value="25">25</option><option :value="50">50</option><option :value="100">100</option></select></label>
        <div class="flex items-center gap-3">
          <span>{{ first }}–{{ last }} / {{ count }} 筆</span>
          <button class="icon-btn border border-slate-200" title="上一頁" :disabled="currentPage === 1" @click="currentPage--"><Icon name="chevron" :size="16" class="rotate-180" /></button>
          <span class="font-semibold text-slate-700">{{ currentPage }} / {{ pageCount }}</span>
          <button class="icon-btn border border-slate-200" title="下一頁" :disabled="currentPage === pageCount" @click="currentPage++"><Icon name="chevron" :size="16" /></button>
        </div>
      </div>
    </section>
    <div v-if="dialog" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" @click.self="closeDialog" @keydown.esc="closeDialog">
      <section role="dialog" aria-modal="true" :aria-label="dialogTitle" class="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl" :class="dialog === 'delete' ? 'max-w-md' : 'max-w-2xl'">
        <div class="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <h2 class="text-lg font-bold text-slate-900">{{ dialogTitle }}</h2>
          <button class="icon-btn" title="關閉" :disabled="saving || loadingDetail" @click="closeDialog"><Icon name="close" /></button>
        </div>
        <form class="flex min-h-0 flex-1 flex-col" @submit.prevent="mutate">
          <div class="min-h-0 flex-1 space-y-4 overflow-auto p-5 sm:p-6">
            <div v-if="dialogError" role="alert" class="rounded-lg bg-red-50 p-3 text-sm whitespace-pre-wrap break-words text-danger">{{ dialogError }}</div>
            <div v-if="dialog === 'delete'" class="flex items-start gap-3 text-sm leading-6 text-slate-700"><span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-danger"><Icon name="trash" /></span><div>確定要刪除資料 <strong>{{ readPath(currentRow, page.rowKey) }}</strong>？<p class="text-xs text-slate-500">此操作將送出刪除 API。</p></div></div>
            <p v-else-if="loadingDetail" class="text-sm text-slate-500">載入詳細資料…</p>
            <FormFields v-else-if="!detailFailed" :fields="activeFields" :values="editValues" :original-values="['update', 'replace'].includes(dialog) ? originalValues : null" :disabled="saving" :preview="preview" @change="(key, value) => editValues[key] = value" @configure-field="configureField('form', $event)" @reorder-field="reorderField('form', $event)" />
          </div>
          <div class="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
            <button type="button" class="btn btn-secondary" :disabled="saving || loadingDetail" @click="closeDialog">取消</button>
            <button type="submit" class="btn" :class="dialog === 'delete' ? 'bg-danger text-white hover:bg-red-700' : 'btn-primary'" :disabled="saving || loadingDetail || detailFailed">{{ saving ? '處理中…' : dialog === 'delete' ? '確認刪除' : '儲存' }}</button>
          </div>
        </form>
      </section>
    </div>
  </div>
</template>
