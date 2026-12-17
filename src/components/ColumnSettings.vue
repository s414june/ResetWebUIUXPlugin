<script setup>
import { isPriorityColumn } from '../table.js';
import FieldTranslation from './FieldTranslation.vue';
import ColumnJumpSettings from './ColumnJumpSettings.vue';
defineProps({ column: Object, translationBusy: Boolean, translationState: Object, pages: Array, pageId: String });
const emit = defineEmits(['rename', 'translate']);
</script>
<template>
  <div class="space-y-2.5">
    <label class="flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">隱藏欄位<input v-model="column.hidden" type="checkbox" class="size-4" /></label>
    <label class="block"><span class="label">顯示名稱</span><input v-model="column.label" class="field !py-1.5" @change="emit('rename', column)" /></label>
    <div v-if="column.apiInactive" class="text-xs text-slate-500">目前 API 未使用</div>
    <div class="text-[11px] text-slate-500">API 欄位 <span class="font-mono">{{ column.key }}</span></div>
    <label class="flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs">
      <div><span class="block font-semibold text-slate-700">優先查看</span><span class="mt-0.5 block text-[11px] text-slate-500">{{ isPriorityColumn(column) ? '直接顯示於主表格' : '顯示於展開的詳細資料' }}</span></div>
      <input type="checkbox" :checked="isPriorityColumn(column)" :disabled="column.hidden" class="size-4 shrink-0" @change="column.priority = $event.target.checked" />
    </label>
    <ColumnJumpSettings :column="column" :pages="pages" :page-id="pageId" />
    <details class="text-xs">
      <summary class="cursor-pointer font-semibold text-slate-500">進階設定</summary>
      <FieldTranslation :field="column" :busy="translationBusy" :state="translationState" @translate="emit('translate', $event)" />
      <label class="mt-2 flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">顯示民國年<input v-model="column.rocYear" type="checkbox" class="size-4" /></label>
    </details>
  </div>
</template>
