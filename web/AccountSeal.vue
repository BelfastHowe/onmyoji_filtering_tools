<script setup lang="ts">
import {computed} from 'vue';

// A decorative identifier for the snapshot, independent of account stats and ranking.
const props=defineProps<{id:number}>();
const skies=['#ab92f4','#e98d9e','#73cdec','#e6a569','#69c6bd','#918ff1','#b682cd'];
const shade=computed(()=>skies[props.id%skies.length]);
</script>
<template>
  <svg class="seal" aria-hidden="true" viewBox="0 0 48 48" :style="{'--sky':shade}">
    <circle :cx="id%2?30:18" cy="17" r="10" fill="#fff5d7"/>
    <path d="M2 11h16l5 2H5m21 7h22v2H22M7 18h8l4 1H6" fill="#fff" opacity=".55"/>
    <path d="M-1 36 8 24l3 1 6-4 9 6 9-8 14 10v20H0" fill="#141530" opacity=".45"/>
    <path d="M0 28 11 34l15-6 5 2 19-6v25H0" fill="#12132b" opacity=".76"/>
    <g fill="#101126">
      <path v-if="id%3===0" d="M7 14q17 4 34 0l-3 4-5 1v4h5v2h-5l1 13h-4l-1-13H19l-1 13h-4l1-13h-5v-2h5v-4l-5-1Zm12 5v4h4v-4Zm6 0v4h4v-4Z" fill-rule="evenodd"/>
      <path v-else-if="id%3===1" d="M16 31h2v-3h-4l7-4v-2h-4l6-5 1-6 1 6 6 5h-4v2l7 4h-4v3h2l5 3H11Z"/>
      <path v-else d="M1 14q15 13 35-3L25 22l-7 1 16-4 8-8-5 11-15 4-10 9 4-10Z"/>
      <path d="M0 29q13 9 27 5t22-6v22H0Z"/>
    </g>
    <path d="M6 36h28l-16 2 10 2-5 1" :fill="shade" opacity=".75"/>
  </svg>
</template>
<style scoped>
.seal{width:38px;aspect-ratio:1;flex:none;border-radius:50%;background:linear-gradient(#272550 0%,var(--sky) 49%,#fff3cf 78%);box-shadow:0 0 0 1px #0c0d1d,0 0 0 2px color-mix(in srgb,var(--sky) 62%,#242638)}
</style>
