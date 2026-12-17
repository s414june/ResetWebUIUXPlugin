<script setup>
import { computed } from 'vue';
import { cellText } from '../table.js';
const props = defineProps({ value: null, column: Object });
const reserved = new Set(['__proto__', 'constructor', 'prototype']);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const keys = computed(() => {
  if (!Array.isArray(props.value)) return [];
  return [...new Set(props.value.flatMap((item) => isObject(item) ? Object.keys(item).filter((key) => !reserved.has(key)) : []))];
});
const entries = computed(() => isObject(props.value) ? Object.entries(props.value).filter(([key]) => !reserved.has(key)) : []);
</script>
<template>
  <div v-if="Array.isArray(value) && value.length && keys.length" class="w-fit max-w-full overflow-x-auto rounded-md border border-slate-200">
    <table class="w-auto border-collapse text-left text-xs">
      <thead class="bg-slate-50 text-slate-600"><tr><th v-for="key in keys" :key="key" class="whitespace-nowrap px-3 py-2">{{ key }}</th></tr></thead>
      <tbody>
        <tr v-for="(item, index) in value" :key="index" class="border-t border-slate-100">
          <td v-for="key in keys" :key="key" class="px-3 py-2 align-top"><StructuredValue :value="isObject(item) ? item[key] : undefined" /></td>
        </tr>
      </tbody>
    </table>
  </div>
  <div v-else-if="Array.isArray(value) && value.length" class="flex flex-wrap gap-1.5">
    <span v-for="(item, index) in value" :key="index" class="rounded bg-slate-100 px-2 py-1"><StructuredValue :value="item" :column="column" /></span>
  </div>
  <table v-else-if="entries.length" class="w-auto border-collapse text-left text-xs">
    <tbody>
      <tr v-for="[key, item] in entries" :key="key" class="border-b border-slate-100 last:border-0">
        <th class="whitespace-nowrap px-2 py-1.5 align-top font-medium text-slate-500">{{ key }}</th>
        <td class="px-2 py-1.5"><StructuredValue :value="item" /></td>
      </tr>
    </tbody>
  </table>
  <span v-else class="break-words whitespace-pre-wrap">{{ cellText(value, column) }}</span>
</template>
