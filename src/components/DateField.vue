<script setup>
import { ref, watch } from 'vue';
import { dateForApi, gregorianInput, parseRocInput, rocInput } from '../dates.js';
const props = defineProps({ value: null, rocYear: Boolean, dateStyle: String, required: Boolean, disabled: Boolean });
const emit = defineEmits(['change']);
const text = ref(props.rocYear ? rocInput(props.value) : gregorianInput(props.value));
watch(() => props.value, (value) => {
  if (props.rocYear && parseRocInput(text.value) && parseRocInput(text.value) === gregorianInput(value)) return;
  text.value = props.rocYear ? rocInput(value) : gregorianInput(value);
});
watch(() => props.rocYear, () => { text.value = props.rocYear ? rocInput(props.value) : gregorianInput(props.value); });

function formatOnBlur() {
  if (props.rocYear && parseRocInput(text.value)) text.value = rocInput(props.value);
}
function update(event) {
  const input = event.target;
  text.value = input.value;
  const gregorian = props.rocYear ? parseRocInput(input.value) : input.value;
  const valid = !input.value || Boolean(gregorian);
  input.setCustomValidity(valid ? '' : '請輸入有效的民國日期，例如 115/12/17');
  if (valid) emit('change', dateForApi(gregorian, props.value, props.dateStyle));
}
</script>
<template>
  <input :type="rocYear ? 'text' : 'date'" class="field" :value="text" :required="required" :disabled="disabled" :placeholder="rocYear ? '民國年/月/日' : undefined" @input="update" @blur="formatOnBlur" />
</template>
