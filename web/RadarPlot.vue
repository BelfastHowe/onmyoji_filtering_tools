<script setup lang="ts">
import {computed} from 'vue';
const props=defineProps<{values:number[];scale:number;unit:string;name:string}>();

// Position 1 is upper left, and 2–6 follow the same order as the equipment wheel.
const axes=Array.from({length:6},(_,i)=>{
  const angle=(-120-i*60)*Math.PI/180;
  return {x:66*Math.cos(angle),y:66*Math.sin(angle)};
});
const outline=axes.map(p=>p.x+','+p.y).join(' ');
const vertices=computed(()=>axes.map(({x,y},i)=>{
  const ratio=props.values[i]/props.scale;
  return {x:x*ratio,y:y*ratio};
}));
const shape=computed(()=>'M'+vertices.value.map(p=>p.x+','+p.y).join('L')+'Z');
</script>
<template>
  <svg viewBox="-116 -99 232 198" role="img"
    :aria-label="name+'，'+values.map((v,i)=>(i+1)+'号位 '+v.toFixed(2)+unit).join('，')">
    <g fill="none" stroke="#434560">
      <polygon v-for="n in 4" :key="n" :points="outline" :transform="'scale('+n/4+')'" vector-effect="non-scaling-stroke"/>
      <line v-for="(p,i) in axes" :key="i" :x2="p.x" :y2="p.y"/>
    </g>
    <g class="radar-shape">
      <path :d="shape" fill="#a68bff45" stroke="#b499ff" stroke-width="1.7" stroke-linejoin="round"/>
      <circle v-for="(p,i) in vertices" :key="i" :cx="p.x" :cy="p.y" r="2.6" fill="#f6d9ab"/>
    </g>
    <text v-for="(p,i) in axes" :key="i" :x="p.x*1.32" :y="p.y*1.32-1" fill="#abb0d1" text-anchor="middle">
      {{i+1}}号<tspan :x="p.x*1.32" dy="14" fill="#f2f2fe">{{values[i].toFixed(2)+unit}}</tspan>
    </text>
  </svg>
</template>
<style scoped>
svg{display:block;width:100%;height:var(--plot-height,198px);font-size:12px}
</style>
