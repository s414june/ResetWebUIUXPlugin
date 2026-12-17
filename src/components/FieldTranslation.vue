<script setup>
import { computed } from 'vue';
import { fieldTranslationText } from '../field-labels.js';
const props = defineProps({ field: Object, busy: Boolean, state: Object });
const emit = defineEmits(['translate']);
const active = computed(() => Boolean(props.state && props.state.id === props.field.id));
</script>
<template>
  <button type="button" class="btn btn-secondary mt-2 w-full !py-1.5 !text-xs" :disabled="busy || !fieldTranslationText(field)" @click="emit('translate', field)">
    {{ active && state.pending ? '翻譯中…' : '重新翻譯欄位' }}
  </button>
  <p v-if="active && state.message" role="status" class="mt-1 text-xs" :class="state.failed ? 'text-warning' : 'text-success'">{{ state.message }}</p>
</template>
