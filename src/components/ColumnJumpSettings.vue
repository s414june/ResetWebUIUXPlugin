<script setup>
import { computed } from 'vue';
import { jumpTargets } from '../jumps.js';
import Icon from './Icon.vue';

const props = defineProps({ column: Object, pages: { type: Array, default: () => [] }, pageId: String });
const destinations = computed(() => props.pages.filter((page) => page.id !== props.pageId));
const links = computed(() => props.column.jumpLinks || []);
function targetPage(rule) {
  return destinations.value.find((page) => page.id === rule.targetPageId);
}
function choosePage(rule, id) {
  rule.targetPageId = id;
  rule.target = jumpTargets(targetPage(rule))[0]?.value || '';
}
function addLink() {
  props.column.jumpLinks ||= [];
  const destination = destinations.value.find((page) => jumpTargets(page).length) || destinations.value[0];
  const rule = { id: crypto.randomUUID(), label: '', targetPageId: destination?.id || '', target: jumpTargets(destination)[0]?.value || '' };
  props.column.jumpLinks.push(rule);
}
</script>
<template>
  <details class="text-xs">
    <summary class="cursor-pointer font-semibold text-slate-500">跳轉設定 <span v-if="links.length" class="text-primary">（{{ links.length }}）</span></summary>
    <div class="mt-2 space-y-2">
      <div v-for="(rule, index) in links" :key="rule.id" class="space-y-2 rounded-md border border-slate-200 bg-white p-2.5">
        <div class="flex items-center justify-between"><span class="font-semibold text-slate-700">{{ rule.label || targetPage(rule)?.name || '跳轉' }}</span><button type="button" class="icon-btn !size-6 hover:text-danger" title="移除跳轉" @click="column.jumpLinks.splice(index, 1)"><Icon name="trash" :size="14" /></button></div>
        <label class="block"><span class="label">跳轉名稱</span><input v-model="rule.label" class="field !py-1.5" :placeholder="targetPage(rule)?.name || '例如：編輯病人資料'" /></label>
        <label class="block"><span class="label">目標 CRUD 頁面</span><select :value="rule.targetPageId" class="field !px-2 !py-1.5" @change="choosePage(rule, $event.target.value)">
          <option value="">請選擇頁面</option><option v-if="rule.targetPageId && !targetPage(rule)" :value="rule.targetPageId">已移除的頁面</option>
          <option v-for="page in destinations" :key="page.id" :value="page.id">{{ page.name }}（{{ page.path }}）</option>
        </select></label>
        <label class="block"><span class="label">對應 GET API 欄位</span><select v-model="rule.target" class="field !px-2 !py-1.5">
          <option value="">請選擇對應欄位</option>
          <option v-if="rule.target && !jumpTargets(targetPage(rule)).some(item => item.value === rule.target)" :value="rule.target">目前 API 未使用此欄位</option>
          <option v-for="target in jumpTargets(targetPage(rule))" :key="target.value" :value="target.value">{{ target.label }}</option>
        </select></label>
        <div v-if="targetPage(rule) && !jumpTargets(targetPage(rule)).length" class="text-warning">請先匯入目標頁面的查詢或明細 GET API。</div>
        <div v-else-if="jumpTargets(targetPage(rule)).find(item => item.value === rule.target)" class="break-all rounded bg-slate-50 p-2 font-mono text-[11px] text-slate-500">GET {{ jumpTargets(targetPage(rule)).find(item => item.value === rule.target).url }}</div>
      </div>
      <button type="button" class="btn btn-secondary w-full !py-1.5 !text-xs" :disabled="!destinations.length" @click="addLink"><Icon name="plus" :size="14" /> 新增跳轉</button>
      <p v-if="!destinations.length" class="text-slate-500">請先建立另一個 CRUD 頁面。</p>
    </div>
  </details>
</template>
