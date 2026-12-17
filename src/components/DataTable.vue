<script setup>
import { computed, ref, watch } from 'vue';
import { cellText, detailGroups, readColumn, tableColumns } from '../table.js';
import Icon from './Icon.vue';
import StructuredValue from './StructuredValue.vue';
import FieldTools from './FieldTools.vue';
import { useFieldDrag } from '../field-drag.js';
import { jumpChoices, resolveJumpTarget } from '../jumps.js';
const props = defineProps({ columns: Array, rows: Array, editable: Boolean, replaceable: Boolean, deletable: Boolean, emptyMessage: String, disabled: Boolean, compact: Boolean, preview: Boolean, pages: { type: Array, default: () => [] } });
const emit = defineEmits(['edit', 'replace', 'delete', 'configure-field', 'reorder-field', 'jump']);
const { dragId, overId, start, over, drop, leave, end, keyMove } = useFieldDrag((from, to) => emit('reorder-field', { from, to }));
const expanded = ref(new Set());
const partition = computed(() => tableColumns(props.columns, props.rows));
const rowJumps = computed(() => props.rows.map((row) => jumpChoices(props.columns, row, props.pages)));
const hasJumps = computed(() => props.columns.some((column) => !column.apiInactive && !column.key.includes('[]')
  && column.jumpLinks?.some((rule) => resolveJumpTarget(props.pages, rule))));
const hasActions = computed(() => props.editable || props.replaceable || props.deletable || hasJumps.value);
const hasDetails = computed(() => partition.value.details.length > 0);
const columnCount = computed(() => Math.max(1, partition.value.visible.length + Number(hasActions.value) + Number(hasDetails.value)));
const expandedDetails = computed(() => new Map(
  [...expanded.value].filter((index) => index < props.rows.length)
    .map((index) => [index, detailGroups(props.rows[index], partition.value.details, props.columns.filter((column) => column.hidden && !column.apiInactive && column.jumpLinks?.length))]),
));
watch(() => props.rows, () => expanded.value.clear());
function toggle(index) {
  if (expanded.value.has(index)) expanded.value.delete(index);
  else expanded.value.add(index);
}
function selectJump(event, index) {
  const choice = rowJumps.value[index]?.find((item) => item.id === event.target.value);
  event.target.value = '';
  if (choice) emit('jump', choice);
}
</script>
<template>
  <div class="max-w-full overflow-x-auto" :class="compact ? 'w-fit' : 'w-full'">
    <table class="min-w-max border-collapse text-left text-sm" :class="compact ? 'w-auto' : 'w-full'">
      <thead class="border-y border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
        <tr>
          <th v-if="!hasActions && !hasDetails && !partition.visible.length" scope="col" class="px-4 py-3.5">資料</th>
          <th v-if="hasDetails" scope="col" class="w-20 px-3 py-3.5">明細</th>
          <th v-if="hasActions" scope="col" class="w-32 px-4 py-3.5">操作</th>
          <th v-for="column in partition.visible" :key="column.id" scope="col" class="px-4 py-3.5"
            :data-column-id="column.id" :class="{ 'bg-primary-50 ring-2 ring-inset ring-primary': preview && overId === column.id, 'opacity-50': preview && dragId === column.id }"
            @dragover="preview && over($event, column, 'columns')" @dragleave="preview && leave($event, column)" @drop="preview && drop($event, column, 'columns')">
            <div class="flex items-center gap-1">
              <span>{{ column.label }}</span>
              <FieldTools v-if="preview" :field="column" @configure="emit('configure-field', $event)" @drag-start="start($event, column, 'columns')" @drag-end="end" @key-move="keyMove(column, partition.visible, $event)" />
            </div>
          </th>
        </tr>
      </thead>
      <tbody>
        <template v-for="(row, index) in rows" :key="index">
          <tr class="border-b border-slate-100 bg-white hover:bg-slate-50" :class="expanded.has(index) ? '!bg-primary-50/50' : ''">
            <td v-if="!hasActions && !hasDetails && !partition.visible.length" class="px-4 py-3 text-slate-400">欄位已隱藏</td>
            <td v-if="hasDetails" class="px-3 py-3">
              <button type="button" class="flex items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary-50" :aria-expanded="expanded.has(index)" :aria-label="(expanded.has(index) ? '收合' : '展開') + '第 ' + (index + 1) + ' 筆詳細資料'" @click="toggle(index)">
                <Icon name="chevron" :size="15" :class="expanded.has(index) ? 'rotate-90' : ''" /> {{ expanded.has(index) ? '收合' : '展開' }}
              </button>
            </td>
            <td v-if="hasActions" class="px-3 py-3">
              <div class="flex items-center gap-1.5">
                <button v-if="editable" type="button" class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-blue-200 px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary-50" :disabled="disabled" @click="emit('edit', row)"><Icon name="edit" :size="14" /> {{ replaceable ? '部分修改' : '修改' }}</button>
                <button v-if="replaceable" type="button" class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-blue-200 px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary-50" :disabled="disabled" @click="emit('replace', row)"><Icon name="edit" :size="14" /> {{ editable ? '完整修改' : '修改' }}</button>
                <button v-if="deletable" type="button" class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-danger hover:bg-red-50" :disabled="disabled" @click="emit('delete', row)"><Icon name="trash" :size="14" /> 刪除</button>
                <select v-if="rowJumps[index]?.length" class="field !w-auto !max-w-48 !px-2 !py-1.5 !text-xs font-semibold text-primary" :aria-label="'跳轉第 ' + (index + 1) + ' 筆資料'" :disabled="disabled" @change="selectJump($event, index)">
                  <option value="">跳轉</option>
                  <option v-for="choice in rowJumps[index]" :key="choice.id" :value="choice.id">{{ choice.label }}</option>
                </select>
              </div>
            </td>
            <td v-for="column in partition.visible" :key="column.id" class="max-w-72 truncate px-4 py-3.5 text-slate-700" :title="cellText(readColumn(row, column.key), column)">{{ cellText(readColumn(row, column.key), column) }}</td>
          </tr>
          <tr v-if="hasDetails && expanded.has(index)" class="border-b border-slate-200 bg-slate-50">
            <td :colspan="columnCount" class="p-4 align-top sm:p-5">
              <div class="w-full [contain:inline-size]">
                <section class="w-fit max-w-full space-y-4 rounded-lg border border-slate-200 bg-white p-4 text-left">
                  <h3 class="flex items-center gap-2 text-sm font-bold text-slate-800"><Icon name="table" :size="16" class="text-primary" /> 詳細資料</h3>
                  <div v-if="expandedDetails.get(index)?.fields.length" class="w-fit max-w-full overflow-x-auto rounded-md border border-slate-200">
                    <table class="w-auto border-collapse text-left text-sm">
                      <thead class="bg-slate-50 text-xs text-slate-600"><tr><th scope="col" class="min-w-24 whitespace-nowrap px-3 py-2">欄位</th><th scope="col" class="min-w-24 whitespace-nowrap px-3 py-2">資料</th></tr></thead>
                      <tbody>
                        <tr v-for="{ column, value } in expandedDetails.get(index).fields" :key="column.id" class="border-t border-slate-100"
                          :data-column-id="column.id" :class="{ 'bg-primary-50 ring-2 ring-inset ring-primary': preview && overId === column.id, 'opacity-50': preview && dragId === column.id }"
                          @dragover="preview && over($event, column, 'detail-' + index)" @dragleave="preview && leave($event, column)" @drop="preview && drop($event, column, 'detail-' + index)">
                          <th scope="row" class="whitespace-nowrap px-3 py-2 text-left align-top font-medium text-slate-600">
                            <div class="flex items-center gap-1"><span>{{ column.label }}</span><FieldTools v-if="preview" :field="column" @configure="emit('configure-field', $event)" @drag-start="start($event, column, 'detail-' + index)" @drag-end="end" @key-move="keyMove(column, expandedDetails.get(index).fields.map(item => item.column), $event)" /></div>
                          </th>
                          <td class="max-w-md px-3 py-2 text-left align-top text-slate-700"><StructuredValue :value="value" :column="column" /></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <section v-for="group in expandedDetails.get(index)?.arrays || []" :key="group.path" class="w-fit max-w-full space-y-2">
                    <div class="flex items-center gap-2 text-sm font-semibold text-slate-700"><span>{{ group.path || '資料列表' }}</span><span class="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-normal text-slate-500">{{ group.rows.length }} 筆</span></div>
                    <div class="w-fit max-w-full overflow-x-auto rounded-md border border-slate-200">
                      <DataTable :columns="group.columns" :rows="group.rows" :pages="pages" :preview="preview" compact empty-message="沒有詳細資料" @configure-field="emit('configure-field', $event)" @reorder-field="emit('reorder-field', $event)" @jump="emit('jump', $event)" />
                    </div>
                  </section>
                </section>
              </div>
            </td>
          </tr>
        </template>
        <tr v-if="!rows.length"><td :colspan="columnCount" class="px-4 py-14 text-center text-sm text-slate-400">{{ emptyMessage || '目前沒有資料' }}</td></tr>
      </tbody>
    </table>
  </div>
</template>
