<script setup>
import Icon from './Icon.vue';
</script>
<template>
  <div class="flex items-center gap-2.5">
    <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-white shadow-sm"><Icon name="logo" :size="23" /></div>
    <div>
      <div class="text-lg leading-5 font-bold tracking-tight text-slate-900">reset<span class="text-primary">.</span></div>
      <div class="mt-0.5 text-[10px] font-medium tracking-wide text-slate-500">CRUD STUDIO</div>
    </div>
  </div>
</template>
