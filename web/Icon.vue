<script setup lang="ts">
const paths = {
  sparkles:'M10 3q0 9 8 9-8 0-8 9 0-9-8-9 8 0 8-9ZM19 2v6m-3-3h6m-3 11v5m-2.5-2.5h5',
  still:'M3 3l18 18M9 5l1-2q0 9 8 9l-2 1m-4 3-2 5q0-9-8-9l4-1m13-9v6m-3-3h6',
  add: 'M5 12h14M12 5v14',
  trash: 'M3 6h18M9 6V3h6v3M5.5 6l1 14a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7',
  people: 'M15 21v-2a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v2M13 7.5a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 4a4 4 0 0 1 0 7.5M17 14a5 5 0 0 1 4 5v2',
  soul: 'M12 2C9 8 3 8 3 14a9 9 0 1 0 18 0c0-3-1-5-3-7-.1 1.5-.7 2.6-1.7 3.3C16 7 15 4 12 2Zm0 11c-.7 2-3.1 2.7-3.1 5.1a3.1 3.1 0 0 0 6.2 0c0-2.4-2.1-3.5-3.1-5.1Z',
  star: 'm12 2 3.1 6.6 7.1.9-5.3 5.1 1.4 7.1-6.3-3.5-6.3 3.5 1.4-7.1-5.3-5.1 7.1-.9Z',
  rank: 'M3 20V10h6v10m0 0V4h6v16m0 0v-7h6v7M2 20h20',
  team: 'm12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5',
  search: 'M17 10.5a6.9 6.9 0 1 1-13.8 0 6.9 6.9 0 1 1 13.8 0ZM15.2 15.5 21 21',
  data: 'M20 6a8 3.4 0 1 1-16 0 8 3.4 0 1 1 16 0ZM4 6v12a8 3.4 0 1 0 16 0V6M4 12a8 3.4 0 1 0 16 0',
  down: 'm6 9 6 6 6-6',
  right: 'm9 5 7 7-7 7',
  back: 'M20 12H4m7-7-7 7 7 7',
  asc: 'M6 20V4M2 8l4-4 4 4M12 6h3m-3 6h6m-6 6h9',
  desc: 'M6 4v16m-4-4 4 4 4-4m2-10h9m-9 6h6m-6 6h3',
  filter: 'M3 7h3m5 0h10m-18 10h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Zm7 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z',
  close: 'm6 6 12 12M6 18 18 6',
  check: 'm4 12 5 5 11-11',
  density: 'M3 5h18M3 10h18M3 15h18M3 20h18',
  external: 'M14 4h6v6m0-6L10 14m0-9H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5',
};
defineProps<{name:keyof typeof paths}>();
</script>
<template>
  <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="paths[name]"/></svg>
</template>
