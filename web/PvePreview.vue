<script lang="ts">
export interface PreviewMetric {
  key: string;
  label: string;
  value: number | null;
  ids: string[];
}
</script>
<script setup lang="ts">
import { computed, ref } from 'vue';
import {dismiss} from './motion';
import { bossSets, fourSets } from '../app/pve';
const props=defineProps<{metrics:PreviewMetric[]; selected:PreviewMetric|null}>();
const emit=defineEmits<{choose:[metric:PreviewMetric]}>();
const dialog=ref<HTMLDialogElement>();
const metricsByKey=computed(()=>new Map(props.metrics.map(m=>[m.key,m])));
const overall=computed(()=>metricsByKey.value.get('pve/mean/须佐之男')?.value);
const otherPresets=[
  {key:'pve/天照/狂骨/鬼灵歌伎',set:'狂骨 + 鬼灵歌伎',hero:'魂土天照',unit:'damage'},
  {key:'pve/玉藻前/破势/荒骷髅',set:'破势 + 荒骷髅',hero:'超星玉藻前',unit:'damage'},
  {key:'pve/inaba/loose',set:'散件',hero:'因幡辉夜姬',unit:'percent'},
  {key:'pve/inaba/fire',set:'火灵',hero:'因幡辉夜姬',unit:'percent'},
  {key:'pve/yue/defense',set:'散件',hero:'不见岳',unit:'defense'}
];
const rows=computed(()=>fourSets.map(set=>{
  const metrics=bossSets.map(boss=>metricsByKey.value.get(['pve','须佐之男',set,boss].join('/')));
  // A computed but infeasible preset contributes zero. An uncomputed snapshot has no mean.
  const mean=metrics.every(m=>m!==undefined)
    ? metrics.reduce((sum,m)=>sum+(m?.value??0),0)/metrics.length : null;
  return {set,metrics,mean};
}));
const others=computed(()=>otherPresets.map(p=>({...p,metric:metricsByKey.value.get(p.key)})));
function score(value:number|null|undefined,unit='damage') {
  if(value==null)return '暂无';
  if(unit==='percent')return value.toFixed(2)+'%';
  if(unit==='defense')return value.toFixed(2);
  return (Math.round(value*10000)/10000).toFixed(0);
}
function open(metric?:PreviewMetric){
  if(metric?.value==null)return;
  emit('choose',metric);
  dialog.value?.showModal();
}
</script>
<template>
  <section class="preview" aria-labelledby="preview-title">
    <h2 id="preview-title">PVE 预览
      <button class="help" popovertarget="preview-help" aria-label="指标说明">?</button>
    </h2>
    <div class="controls"><slot name="controls"/></div>
    <p id="preview-help" popover>每行比较同一四件套的三种首领搭配。行平均取这三项的均值，总体平均取当前模式全部 21 项的均值。无法配齐的组合计 0，缺少计算结果时暂不显示均分。点击有分数的搭配可查看六件御魂。</p>
    <p v-if="!metrics.length" class="empty">此快照暂无所选算法的预设结果。可切换算法查看，或回到当前账号库补算。</p>
    <template v-else>
      <div class="overall"><h3>须佐之男 · 21项平均分</h3><strong>{{overall==null?'待计算':overall.toFixed(2)}}</strong></div>
      <div class="matrix" aria-label="须佐之男首领御魂对比">
        <section v-for="(boss,col) in [...bossSets,'平均值']" :key="boss" class="column" :class="'col-'+col" :aria-label="boss">
          <h3>{{boss}}</h3>
          <template v-for="row in rows" :key="row.set">
            <button v-if="col<3" class="card" :disabled="row.metrics[col]?.value==null"
              :aria-label="'须佐之男，'+row.set+'，'+boss+'，'+score(row.metrics[col]?.value)"
              :class="{chosen:selected?.key && selected.key===row.metrics[col]?.key}" @click="open(row.metrics[col])">
              <span><small>御魂</small>{{row.set}}</span>
              <span><small>指标</small><em>{{score(row.metrics[col]?.value)}}</em></span>
            </button>
            <div v-else class="card average" :class="{chosen:selected?.key==='pve/mean/'+row.set}">
              <span><small>御魂</small>{{row.set}}</span>
              <span><small>指标</small><em>{{score(row.mean)}}</em></span>
            </div>
          </template>
        </section>
      </div>
      <section class="others" aria-labelledby="others-title">
        <h3 id="others-title">其他</h3>
        <div class="other-grid">
          <button v-for="p in others" :key="p.key" class="card other" :disabled="p.metric?.value==null"
            :class="{chosen:selected?.key===p.key}" @click="open(p.metric)">
            <b>{{p.set}}</b>
            <span><small>式神</small>{{p.hero}}</span>
            <span><small>指标</small><em>{{score(p.metric?.value,p.unit)}}</em></span>
          </button>
        </div>
      </section>
    </template>
    <dialog ref="dialog" class="pve-loadout" aria-labelledby="loadout-title" @cancel.prevent="dismiss(dialog)" @click.self="dismiss(dialog)">
      <div><header><h3 id="loadout-title">{{selected?.label}}</h3><button autofocus @click="dismiss(dialog)">关闭配装</button></header>
        <slot/>
      </div>
    </dialog>
  </section>
</template>
<style scoped>
.preview{padding-bottom:12px}
.help{display:inline-grid;place-items:center;vertical-align:middle;border-radius:50%;width:20px;height:20px;padding:0;font:bold 13px/1 system-ui;color:var(--accent)}
#preview-help{max-width:min(360px,88vw);padding:16px;line-height:1.8}
.overall{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:18px;padding:14px 18px;background:linear-gradient(110deg,#2b2a48,#392c42);border:1px solid #ffffff12;border-radius:10px}
.overall strong{font-size:25px;color:var(--gold)}
.matrix,.other-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--gap)}
.column{display:grid;gap:var(--gap);min-width:0}
.column h3{padding:12px 4px;text-align:center;font-size:16px;border-radius:9px;background:color-mix(in srgb,var(--ink) 12%,var(--panel));color:var(--ink)}
.col-0{--ink:#98c9ff}.col-1{--ink:var(--mint)}.col-2{--ink:var(--gold)}.col-3{--ink:#ceafff}
.card{display:flex;flex-direction:column;align-items:stretch;justify-content:center;width:100%;height:100%;min-height:78px;gap:3px;padding:12px clamp(10px,1.6vw,24px);text-align:left;color:var(--text);background:var(--raised);border:1px solid var(--line);border-radius:10px}
.card>span{display:flex;align-items:baseline;gap:10px;line-height:1.4}
.card small{font-size:13px}
.card em{font-size:18px;font-weight:650;font-style:normal;color:var(--ink,var(--accent))}
.card.average{background:#29253e}
button.card:hover:enabled,.card.chosen{border-color:var(--ink,var(--accent));background:var(--selected)}
button.card:disabled{opacity:1;color:var(--muted)}
.card:disabled em{font-size:14px;color:var(--muted)}
.others{border-top:1px solid var(--line);margin-top:24px;padding-top:18px}
.others h3{margin-bottom:18px}
.other>b{text-align:center;font-weight:550;border-bottom:1px solid var(--line);padding-bottom:10px;margin-bottom:10px}
.empty{text-align:center;color:var(--muted)}
.pve-loadout{width:min(590px,94vw);max-height:92dvh;padding:0;overscroll-behavior:contain}
.pve-loadout>div{padding:16px}.pve-loadout header{display:flex;align-items:center;justify-content:space-between;gap:10px}.pve-loadout header button{flex-shrink:0}
@media(max-width:680px){
  .matrix{display:flex;flex-direction:column;gap:20px}
  .column,.other-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .column h3{grid-column:1/-1;padding:9px 4px}
  .card{min-height:72px;padding:10px}.other{min-height:128px}.other>b{margin-bottom:7px}
  .preview>h2{font-size:20px;padding:8px 0 16px;margin-bottom:12px}
}
</style>
