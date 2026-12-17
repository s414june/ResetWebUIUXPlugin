<script setup>
import { FIELD_TYPES } from '../crud.js';
import { usesDateControl } from '../dates.js';
import DateField from './DateField.vue';
import Icon from './Icon.vue';
import FieldTranslation from './FieldTranslation.vue';
const emit = defineEmits(['rename', 'translate']);
const props = defineProps({ fields: Array, editFields: Boolean, responseColumns: { type: Array, default: () => [] }, translationBusy: Boolean, translationState: Object, single: Boolean });
function move(index, direction) {
  const [field] = props.fields.splice(index, 1);
  props.fields.splice(index + direction, 0, field);
}
</script>
<template>
  <div class="space-y-3">
    <div v-if="!single" class="flex items-center justify-between gap-2">
      <h3 class="text-sm font-bold">{{ editFields ? '新增 / 修改欄位' : '查詢條件欄位' }} <span class="ml-1 text-xs font-normal text-slate-400">{{ fields.length }}</span></h3>
      <span class="rounded-full bg-primary-50 px-2 py-1 text-[11px] font-semibold text-primary">API 匯入</span>
    </div>
    <div v-if="!fields.length" class="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">偵測並匯入 API 後會自動產生欄位。</div>
    <div v-for="(field, index) in fields" :key="field.id" class="rounded-lg border border-slate-200 p-3" :class="field.hidden || field.queryActive === false ? 'bg-slate-100' : 'bg-slate-50'">
      <div v-if="!single" class="mb-2 flex items-center justify-between gap-1"><span class="min-w-0 truncate text-xs font-bold text-slate-700">{{ field.label || '欄位 ' + (index + 1) }}</span>
        <div class="flex shrink-0">
          <button class="icon-btn !size-6" title="向上移動" :disabled="index === 0" @click="move(index, -1)"><Icon name="up" :size="15" /></button>
          <button class="icon-btn !size-6" title="向下移動" :disabled="index === fields.length - 1" @click="move(index, 1)"><Icon name="down" :size="15" /></button>
        </div>
      </div>
      <div class="space-y-2.5">
        <label class="flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">隱藏欄位<input v-model="field.hidden" type="checkbox" class="size-4" /></label>
        <label class="block"><span class="label">顯示名稱</span><input v-model="field.label" class="field !py-1.5" @change="emit('rename', field)" /></label>
        <label class="block"><span class="label">顯示類型</span><select v-model="field.type" @change="field.typeSource = 'manual'" class="field !px-2 !py-1.5"><option v-for="[type, label] in FIELD_TYPES" :key="type" :value="type">{{ label }}</option></select></label>
        <div v-if="field.queryActive === false" class="text-xs text-slate-500">目前 API 未使用</div>
        <div class="text-[11px] text-slate-500">API 欄位 <span class="font-mono">{{ field.apiSource?.split(':').slice(1).join(':') || field.key }}</span></div>
        <template v-if="['select', 'checkboxGroup'].includes(field.type)">
          <label class="flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">下次偵測<input v-model="field.detectOptions" type="checkbox" class="size-4" /></label>
          <label class="block"><span class="label">選項（每行 value|顯示文字）</span><textarea v-model="field.options" class="field !py-1.5 font-mono" rows="3" /></label>
        </template>
        <label v-if="field.type === 'checkbox'" class="block"><span class="label">預設值</span><select :value="field.defaultValue === true || field.defaultValue === 'true' ? 'true' : 'false'" class="field !py-1.5" @change="field.defaultValue = $event.target.value; field.defaultSource = 'manual'"><option value="true">是</option><option value="false">否</option></select></label>
        <label v-else-if="usesDateControl(field, field.defaultValue)" class="block"><span class="label">預設值</span><DateField :value="field.defaultValue" :roc-year="Boolean(field.rocYear)" :date-style="field.dateStyle || (field.type === 'number' ? 'compact-number' : undefined)" @change="field.defaultValue = $event; field.defaultSource = 'manual'" /></label>
        <label v-else class="block"><span class="label">預設值</span><input v-model="field.defaultValue" class="field !py-1.5" @change="field.defaultSource = 'manual'" /></label>
        <label class="flex items-center gap-2 text-xs text-slate-600"><input v-model="field.required" type="checkbox" @change="field.requiredSource = 'manual'" /> 必填欄位</label>
        <label v-if="editFields" class="flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">不可修改<input v-model="field.readOnly" type="checkbox" class="size-4" /></label>
        <details class="text-xs">
          <summary class="cursor-pointer font-semibold text-slate-500">進階設定</summary>
          <FieldTranslation :field="field" :busy="translationBusy" :state="translationState" @translate="emit('translate', $event)" />
          <label class="mt-2 flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">顯示民國年<input v-model="field.rocYear" type="checkbox" class="size-4" /></label>
          <label v-if="editFields" class="mt-2 block"><span class="label">修改時對應的 Response 欄位</span><select v-model="field.dataPath" class="field !py-1.5"><option value="">使用 API 欄位名稱</option><option v-if="field.dataPath && !responseColumns.some(column => column.key === field.dataPath)" :value="field.dataPath">{{ field.dataPath }}</option><option v-for="column in responseColumns" :key="column.id" :value="column.key">{{ column.label }}（{{ column.key }}）</option></select></label>
        </details>
      </div>
    </div>
  </div>
</template>
