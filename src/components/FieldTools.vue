<script setup>
import Icon from './Icon.vue';
defineProps({ field: Object });
const emit = defineEmits(['configure', 'drag-start', 'drag-end', 'key-move']);
function keyMove(event, direction) {
  event.preventDefault();
  emit('key-move', direction);
}
</script>
<template>
  <span class="inline-flex shrink-0 items-center gap-0.5">
    <button type="button" class="icon-btn !size-6 !cursor-grab active:!cursor-grabbing" draggable="true"
      :title="'拖曳排序 ' + field.label" :aria-label="'拖曳排序 ' + field.label"
      @dragstart.stop="emit('drag-start', $event)" @dragend.stop="emit('drag-end')"
      @keydown.left.stop="keyMove($event, -1)" @keydown.up.stop="keyMove($event, -1)"
      @keydown.right.stop="keyMove($event, 1)" @keydown.down.stop="keyMove($event, 1)">
      <Icon name="grip" :size="16" />
    </button>
    <button type="button" class="icon-btn !size-6 hover:text-primary" :title="'編輯欄位 ' + field.label" :aria-label="'編輯欄位 ' + field.label" @click.stop="emit('configure', field.id)">
      <Icon name="edit" :size="14" />
    </button>
  </span>
</template>
