<script setup>
defineProps({ name: String, size: { type: Number, default: 18 } });
const paths = {
  logo: 'M4 7h12l-3-3m3 3-3 3M20 17H8l3 3m-3-3 3-3M4 7v7m16 3v-7',
  plus: 'M12 5v14M5 12h14',
  form: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
  table: 'M4 5h16v14H4zM4 10h16M10 10v9M15 10v9',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-9 9h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18',
  chevron: 'm9 18 6-6-6-6',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  up: 'm7 14 5-5 5 5',
  down: 'm7 10 5 5 5-5',
  close: 'm6 6 12 12M18 6 6 18',
  trash: 'M5 7h14m-10 0V4h6v3m2 0-1 13H8L7 7m3 4v5m4-5v5',
  check: 'm5 12 4 4 10-10',
  play: 'm8 5 12 7-12 7z',
  code: 'm8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18',
  settings: 'M4 7h16M4 17h16M9 4v6m6 4v6',
  edit: 'm4 16 12-12 4 4L8 20H4v-4',
  grip: 'M9 5h1M14 5h1M9 12h1M14 12h1M9 19h1M14 19h1',
  save: 'M5 4h12l3 3v13H4V4h1m3 0v6h8V4M8 20v-6h8v6',
  refresh: 'M20 8a8 8 0 1 0 0 8M20 3v5h-5',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 11v5m0-8h.01',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm5 11.5L21 21',
  menu: 'M4 6h16M4 12h16M4 18h16',
  route: 'M5 5h5v5H5zM14 14h5v5h-5zM7.5 10v6.5H14',
  folder: 'M3 7h7l2 2h9v10H3z',
};
</script>
<template>
  <svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="paths[name]" />
  </svg>
</template>
