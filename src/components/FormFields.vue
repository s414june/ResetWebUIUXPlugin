<script setup>
import { computed } from 'vue';
import { usesDateControl } from '../dates.js';
import DateField from './DateField.vue';
import { hasFilledValue, optionsFor } from '../crud.js';
import { useFieldDrag } from '../field-drag.js';
import FieldTools from './FieldTools.vue';
const props = defineProps({ fields: Array, values: Object, disabled: Boolean, search: Boolean, originalValues: Object, preview: Boolean });
const visibleFields = computed(() => props.fields.filter((field) => !field.hidden));
const emit = defineEmits(['change', 'configure-field', 'reorder-field']);
const { dragId, overId, start, over, drop, leave, end, keyMove } = useFieldDrag((from, to) => emit('reorder-field', { from, to }));
function controlDisabled(field) {
  return props.disabled || (!props.search && Boolean(field.readOnly));
}
function controlRequired(field) {
  return field.required && (field.requiredSource === 'manual' || !props.originalValues || hasFilledValue(props.originalValues[field.key]));
}
function change(field, event) {
  const target = event.target;
  const value = field.type === 'checkbox' ? (target.value === '' ? '' : target.value === 'true')
    : field.type === 'number' && target.value !== '' ? target.valueAsNumber : target.value;
  updateValue(field, value);
}
function updateValue(field, value) {
  if (!controlDisabled(field)) emit('change', field.key, value);
}
function toggleGroup(field, option, values, checked) {
  const selected = new Set(values[field.key] || []);
  if (checked) selected.add(option);
  else selected.delete(option);
  updateValue(field, [...selected]);
}
</script>
<template>
  <div v-if="!visibleFields.length" class="rounded-lg border border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">目前無顯示欄位</div>
  <div v-else class="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2" :class="search ? 'xl:grid-cols-4' : ''">
    <div v-for="field in visibleFields" :key="field.id" class="relative block min-w-0 rounded-md"
      :class="[['textarea', 'json', 'checkboxGroup'].includes(field.type) ? (search ? 'sm:col-span-2 xl:col-span-4' : 'sm:col-span-2') : '', { 'ring-2 ring-primary ring-offset-2': preview && overId === field.id, 'opacity-50': preview && dragId === field.id }]"
      :data-field-id="field.id" @dragover="preview && over($event, field, 'fields')" @dragleave="preview && leave($event, field)" @drop="preview && drop($event, field, 'fields')">
      <div v-if="preview" class="absolute right-0 top-0 z-10">
        <FieldTools :field="field" @configure="emit('configure-field', $event)" @drag-start="start($event, field, 'fields')" @drag-end="end" @key-move="keyMove(field, visibleFields, $event)" />
      </div>
      <fieldset v-if="field.type === 'checkboxGroup'">
        <legend class="label" :class="preview ? 'min-h-6 pr-14' : ''">{{ field.label }} <span v-if="controlRequired(field)" class="text-danger">*</span><span v-if="!search && field.readOnly" class="ml-1 text-[11px] font-normal text-slate-400">不可修改</span></legend>
        <div class="flex flex-wrap gap-x-5 gap-y-2 rounded-lg border border-slate-200 px-3 py-2.5">
          <label v-for="option in optionsFor(field)" :key="option.value" class="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" :checked="(values[field.key] || []).includes(option.value)" :disabled="controlDisabled(field)" @change="toggleGroup(field, option.value, values, $event.target.checked)" />{{ option.label }}
          </label>
        </div>
      </fieldset>
      <label v-else class="block">
        <span class="label" :class="preview ? 'min-h-6 pr-14' : ''">{{ field.label }} <span v-if="controlRequired(field)" class="text-danger">*</span><span v-if="!search && field.readOnly" class="ml-1 text-[11px] font-normal text-slate-400">不可修改</span></span>
        <textarea v-if="['textarea', 'json'].includes(field.type)" rows="3" class="field resize-y" :aria-label="field.label" :required="controlRequired(field)" :value="values[field.key]" :disabled="controlDisabled(field)" @input="change(field, $event)" />
        <select v-else-if="field.type === 'select'" class="field" :aria-label="field.label" :required="controlRequired(field)" :value="values[field.key]" :disabled="controlDisabled(field)" @change="change(field, $event)">
          <option value="">請選擇</option>
          <option v-for="option in optionsFor(field)" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <select v-else-if="field.type === 'checkbox'" class="field" :aria-label="field.label" :value="values[field.key] === '' || values[field.key] == null ? '' : String(Boolean(values[field.key]))" :required="controlRequired(field)" :disabled="controlDisabled(field)" @change="change(field, $event)">
          <option value="">請選擇</option>
          <option value="true">是</option>
          <option value="false">否</option>
        </select>
        <DateField v-else-if="usesDateControl(field, values[field.key])" :aria-label="field.label" :value="values[field.key]" :roc-year="Boolean(field.rocYear)" :date-style="field.dateStyle || (field.type === 'number' ? 'compact-number' : undefined)" :required="controlRequired(field)" :disabled="controlDisabled(field)" @change="updateValue(field, $event)" />
        <input v-else :type="field.type === 'array' ? 'text' : field.type" class="field" :aria-label="field.label" :required="controlRequired(field)" :value="field.type === 'array' && Array.isArray(values[field.key]) ? values[field.key].join(', ') : values[field.key]" :disabled="controlDisabled(field)" @input="change(field, $event)" />
      </label>
    </div>
  </div>
</template>
