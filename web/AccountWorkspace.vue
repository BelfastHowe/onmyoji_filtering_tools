<script setup lang="ts">
import {computed,onMounted,onUnmounted,ref} from 'vue';
import {dismiss,useTabLine} from './motion';
import type {SetStats} from '../app/analysis';
import type {Soul} from '../app/domain';
import {effectGain} from '../app/effects';
import Icon from './Icon.vue';
import AccountSeal from './AccountSeal.vue';
import Teams from './Teams.vue';
import SoulList from './SoulList.vue';
import SetCharts from './SetCharts.vue';
import SpeedPreview from './SpeedPreview.vue';
import PvePreview,{type PreviewMetric as Metric} from './PvePreview.vue';
import GearWheel from './GearWheel.vue';
import SoulDetail from './SoulDetail.vue';
const props=defineProps<{account:{snapshot_id:number;name:string;server_name:string;souls:number;full_souls:number;url:string};metricKey:string;version?:string}>();
const emit=defineEmits<{close:[]}>();
const pages=['一键预设','御魂列表','一速预览','PVE 预览','套装多维度雷达图','套装满速分布情况'] as const;
type Page=typeof pages[number];
const shortTitles:Partial<Record<Page,string>>={
  '套装多维度雷达图':'套装雷达图',
  '套装满速分布情况':'满速分布'
};
const key=props.metricKey;
const page=ref<Page>(key.startsWith('team/')?'一键预设':key.startsWith('pve')?'PVE 预览':key.startsWith('inventory/fullspeed/')?'套装满速分布情况':key.startsWith('inventory/')?'御魂列表':'一速预览');
const mode=ref<'quick'|'optimal'>(key.startsWith('pve/')?'optimal':'quick');
useTabLine(page);
const dense=ref(localStorage.getItem('cbg-library/density')==='compact');
function toggleDensity(){dense.value=!dense.value;localStorage.setItem('cbg-library/density',dense.value?'compact':'comfortable');}
const stats=ref<SetStats[]>([]),metrics=ref<Metric[]>([]),loading=ref(true),error=ref('');
const gear=ref<Soul[]>([]),pick=ref<Metric|null>(null),piece=ref<Soul|null>(null),message=ref('');
const timings=ref<Record<string,number>>({});
const prefix=computed(()=>mode.value==='quick'?'pve-fast/':'pve/');
const totalMs=computed(()=>Object.entries(timings.value).find(([key])=>key.startsWith(prefix.value)&&key.endsWith('/'))?.[1]);
const durations=computed(()=>metrics.value.filter(m=>m.key.startsWith(prefix.value)&&timings.value[m.key]!=null)
  .map(m=>({label:m.label,ms:timings.value[m.key]})).sort((a,b)=>b.ms-a.ms));
function duration(ms:number){return ms>=1000?(ms/1000).toFixed(2)+' 秒':ms.toFixed(2)+' 毫秒';}
const previews=computed(()=>{
  return metrics.value.filter(m=>m.key.startsWith(prefix.value)).map(m=>({...m,key:m.key.replace(/^pve-fast\/[^/]+\//,'pve/')}));
});
const speeds=computed(()=>metrics.value.filter(m=>m.key.startsWith('speed/')));
const secondary=computed(()=>pick.value?.key.startsWith('speed/resist/')?'效果抵抗':/^speed\/(hit|hit-set)\//.test(pick.value?.key||'')?'效果命中':null);
let gearRequest=0;
const speedDialog=ref<HTMLDialogElement>(),heading=ref<HTMLElement>();
function clearGear(){gearRequest++;pick.value=null;gear.value=[];piece.value=null;}
function navigate(next:Page){if(page.value!==next){clearGear();page.value=next;}}
const base='/api/snapshots/'+props.account.snapshot_id;
async function get(path:string){const response=await fetch(base+path);const data=await response.json();if(!response.ok)throw Error(data.error);return data;}
async function choose(m:Metric){
  const request=++gearRequest;pick.value=m;gear.value=[];message.value='正在读取配装…';
  if(page.value==='一速预览')speedDialog.value?.showModal();
  try{const data=await get('/souls?'+new URLSearchParams(m.ids.map(id=>['id',id])));
    if(request!==gearRequest)return;
    if(data.rows.length===6)gear.value=data.rows;else message.value='该快照缺少完整的六件御魂。';
  }catch(e){if(request===gearRequest)message.value=String(e);}
}
async function load(){
  loading.value=true;error.value='';
  try{const data=await get('/detail'+(props.version?'?'+new URLSearchParams({version:props.version}):''));stats.value=data.stats;metrics.value=data.metrics;
    timings.value=data.timings??{};
    if(page.value==='PVE 预览')pick.value=previews.value.find(m=>m.key===key.replace(/^pve-fast\/[^/]+\//,'pve/'))??null;}
  catch(e){error.value=String(e);}finally{loading.value=false;}
}
function escape(e:KeyboardEvent){if(e.key==='Escape'&&!document.querySelector('dialog[open], [popover]:popover-open'))emit('close');}
onMounted(()=>{heading.value?.focus({preventScroll:true});void load();window.addEventListener('keydown',escape);});
onUnmounted(()=>{gearRequest++;window.removeEventListener('keydown',escape);});
</script>
<template>
<main class="frame workspace" :class="{compact:dense}">
  <header class="account-head">
    <div class="account-id"><AccountSeal :id="account.snapshot_id"/><h1 ref="heading" tabindex="-1">{{account.name}}</h1><span>{{account.server_name}}</span></div>
    <div class="account-meta"><span><b>{{account.souls.toLocaleString()}}</b> 件御魂</span><span><b>{{account.full_souls.toLocaleString()}}</b> 六星 +15</span><a :href="account.url" target="_blank" rel="noopener noreferrer">藏宝阁 <Icon name="external"/></a></div>
  </header>
  <div class="module-bar">
    <nav ref="tabLine" class="tab-line" aria-label="账号分析页面">
      <button v-for="p in pages" :key="p" :aria-current="page===p?'page':undefined" @click="navigate(p)">
        <template v-if="shortTitles[p]">
          <span class="full-title">{{p}}</span><span class="short-title">{{shortTitles[p]}}</span>
        </template>
        <template v-else>{{p}}</template>
      </button>
    </nav>
    <button class="density" :aria-pressed="dense" @click="toggleDensity"><Icon name="density"/>紧凑显示</button></div>
  <section class="module-panel" :aria-label="page">
    <div class="module-body" :key="page.startsWith('套装')?'charts':page">
    <h2 v-if="page!=='PVE 预览'" class="module-title">{{page}}</h2>
    <p v-if="error" role="alert" class="error">{{error}} <button @click="load">重试</button></p>
    <p v-else-if="loading" role="status">正在读取账号数据…</p>
    <Teams v-else-if="page==='一键预设'" :snapshot="account.snapshot_id" :version="version" :initial-mode="key.startsWith('team/')?key.split('/')[2]:undefined" :initial-scene="key.startsWith('team/')?key.split('/')[3]:undefined" :initial-index="key.startsWith('team/')?Number(key.split('/')[4]):undefined"/>
    <SoulList v-else-if="page==='御魂列表'" :snapshot="account.snapshot_id" :stats="stats"/>
    <SpeedPreview v-else-if="page==='一速预览'" :metrics="speeds" :initial-key="key.replace(/^secondary\//,'')" @choose="choose"/>
    <PvePreview v-else-if="page==='PVE 预览'" :metrics="previews" :selected="pick" @choose="choose">
      <template #controls>
        <label>预览算法<select v-model="mode" @change="clearGear"><option value="quick">魔方快速</option><option value="optimal">本地最优</option></select></label>
        <details v-if="totalMs!=null" class="timings">
          <summary>计算耗时 {{duration(totalMs)}} · {{durations.length}} 项预设</summary>
          <div v-for="item in durations" :key="item.label"><span>{{item.label}}</span><b>{{duration(item.ms)}}</b></div>
        </details>
        <small v-else-if="previews.length">该结果未记录耗时</small>
      </template>
      <GearWheel v-if="pick?.value!=null && gear.length===6" :gear="gear" :metric-key="pick.key" :value="pick.value" @inspect="piece=$event"/>
      <p v-else role="status">{{message}}</p>
    </PvePreview>
    <SetCharts v-else :stats="stats" :radar="page==='套装多维度雷达图'"/>
    </div>
  </section>
  <dialog ref="speedDialog" class="gear-dialog" @close="clearGear" @cancel.prevent="dismiss(speedDialog)" @click.self="dismiss(speedDialog)"><header><h3>{{pick?.label}}</h3><button autofocus @click="dismiss(speedDialog)">关闭配装</button></header>
    <GearWheel v-if="gear.length===6 && pick?.value!=null" :gear="gear" :metric-key="pick.key" :value="pick.value" @inspect="piece=$event"/>
    <p v-else role="status">{{message}}</p>
    <p v-if="gear.length===6 && secondary">{{secondary}}加成 <strong>{{effectGain(gear,secondary).toFixed(2)}}%</strong></p>
  </dialog>
  <SoulDetail v-if="piece" :soul="piece" :equipped-count="gear.filter(s=>s.suitId===piece?.suitId).length" @close="piece=null"/>
</main>
</template>
<style scoped>
.timings {flex:1 1 22rem;max-width:40rem}
.timings summary {cursor:pointer;color:var(--accent)}
.timings div {display:flex;justify-content:space-between;gap:1rem;padding:.35rem 0;border-bottom:1px solid var(--line);font-size:.88rem}
.timings b {white-space:nowrap;font-variant-numeric:tabular-nums}
</style>
