import { ref } from 'vue';

export function useFieldDrag(reorder) {
  const dragId = ref('');
  const overId = ref('');
  let dragGroup = '';

  function start(event, field, group) {
    dragId.value = field.id;
    dragGroup = group;
    overId.value = '';
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', field.id);
    }
  }

  function over(event, field, group) {
    if (!dragId.value || dragGroup !== group || dragId.value === field.id) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    overId.value = field.id;
  }

  function end() {
    dragId.value = '';
    overId.value = '';
    dragGroup = '';
  }

  function drop(event, field, group) {
    if (!dragId.value || dragGroup !== group) return;
    event.preventDefault();
    reorder(dragId.value, field.id);
    end();
  }

  function leave(event, field) {
    if (overId.value === field.id && !event.currentTarget.contains(event.relatedTarget)) overId.value = '';
  }

  function keyMove(field, fields, direction) {
    const index = fields.findIndex((item) => item.id === field.id);
    const target = fields[index + direction];
    if (index >= 0 && target) reorder(field.id, target.id);
  }

  return { dragId, overId, start, over, drop, leave, end, keyMove };
}
