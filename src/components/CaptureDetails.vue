<script setup>
import { computed } from 'vue';
const props = defineProps({ record: Object });
const format = (value) => JSON.stringify(value, null, 2);
const schema = (fields) => format((fields || []).map((field) => ({ field: field.segments.join('.'), type: field.type })));
const queryText = computed(() => props.record.requestDetail?.query?.text
  || format(Object.fromEntries((props.record.query || []).map((field) => [field.segments[0], field.defaultValue ?? '（未擷取值）']))));
const bodyText = computed(() => props.record.requestDetail?.body?.text
  || (props.record.body?.length ? schema(props.record.body) : props.record.unsupportedBody ? '此格式未擷取內容' : '無要求內容'));
const responseText = computed(() => props.record.responseDetail?.text
  || (props.record.response?.previewRows?.length ? format(props.record.response.previewRows)
    : (props.record.detailResponse || props.record.response)?.columns?.length ? schema((props.record.detailResponse || props.record.response).columns)
    : '無回應內容'));
</script>
<template>
  <div class="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
    <div class="flex flex-wrap items-center gap-2 text-xs">
      <span class="rounded bg-primary-50 px-2 py-1 font-mono font-bold text-primary">{{ record.method }}</span>
      <span class="min-w-0 flex-1 break-all font-mono text-slate-700">{{ record.origin }}{{ record.path }}</span>
      <span class="rounded px-2 py-1 font-semibold" :class="record.status >= 200 && record.status < 300 ? 'bg-green-50 text-success' : 'bg-amber-50 text-warning'">{{ record.status || '—' }} {{ record.statusText }}</span>
    </div>
    <div class="grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2">
      <section class="min-w-0 space-y-2 rounded-lg border border-slate-200 bg-white p-3">
        <div class="flex items-center justify-between gap-2"><h3 class="text-sm font-bold">要求（Request）</h3><span v-if="record.requestDetail?.body?.truncated || record.requestDetail?.query?.truncated" class="text-xs text-warning">部分內容</span></div>
        <div v-if="record.headerNames?.length" class="break-words text-xs text-slate-500">Headers {{ record.headerNames.join('、') }}</div>
        <div class="text-xs font-semibold text-slate-600">Query</div>
        <pre class="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-md bg-slate-50 p-2 font-mono text-xs text-slate-700">{{ queryText }}</pre>
        <div class="text-xs font-semibold text-slate-600">Payload <span v-if="record.requestDetail?.contentType" class="font-normal text-slate-500">{{ record.requestDetail.contentType }}</span></div>
        <div v-if="!record.requestDetail?.body && record.body?.length" class="text-xs text-slate-500">欄位結構</div>
        <pre class="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md bg-slate-50 p-2 font-mono text-xs text-slate-700">{{ bodyText }}</pre>
      </section>
      <section class="min-w-0 space-y-2 rounded-lg border border-slate-200 bg-white p-3">
        <div class="flex items-center justify-between gap-2"><h3 class="text-sm font-bold">回應（Response）</h3><span v-if="record.responseDetail?.truncated" class="text-xs text-warning">部分內容</span></div>
        <div v-if="record.responseMimeType" class="text-xs text-slate-500">{{ record.responseMimeType }}</div>
        <div v-if="!record.responseDetail && (record.response || record.detailResponse)" class="text-xs text-slate-500">回應欄位結構或資料預覽</div>
        <pre class="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-md bg-slate-50 p-2 font-mono text-xs text-slate-700">{{ responseText }}</pre>
      </section>
    </div>
  </div>
</template>
