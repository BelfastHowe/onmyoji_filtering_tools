<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import {changeAccount, useMotion, useTabLine} from './motion';
import AccountWorkspace from './AccountWorkspace.vue';
import Icon from './Icon.vue';
import AccountSeal from './AccountSeal.vue';
import MetricPicker from './MetricPicker.vue';
import Teams from './Teams.vue';
import TemplatePicker from './TemplatePicker.vue';
import type {PreviewMetric as Metric} from './PvePreview.vue';
type Row={snapshot_id:number;name:string;server_name:string;price:number|null;url:string;souls:number;full_souls:number;value:number|null;state:string};
type Filter={key:string;min:string;max:string};
type Catalog={version?:string;activeVersion?:string;counts:{accounts:number;souls:number;full:number};metrics:Metric[];readyModes:string[];batches:{id:number;created:string;accounts:number;version:string}[]};
const catalogue=ref<Catalog>({counts:{accounts:0,souls:0,full:0},metrics:[],readyModes:[],batches:[]});
type SortLevel={key:string;dir:string};
let saved:Partial<{metric:string;dir:string;filters:Filter[];sorts:SortLevel[];templates:string[];match:string;pass:string}>={};
try{saved=JSON.parse(localStorage.getItem('cbg-library/filter-v1')||'{}')??{};}catch{}
const retiredMetrics=new Set(['inventory/points','inventory/matched-points','inventory/rated','inventory/zmax']);
if(saved.metric && retiredMetrics.has(saved.metric))delete saved.metric;
if(Array.isArray(saved.filters))saved.filters=saved.filters.filter(f=>!retiredMetrics.has(f.key));
if(Array.isArray(saved.sorts))saved.sorts=saved.sorts.filter(s=>!retiredMetrics.has(s.key));
const metric=ref(saved.metric||'speed/loose/1'),dir=ref(saved.dir||'desc'),filters=ref<Filter[]>(Array.isArray(saved.filters)?saved.filters:[]);
const search=ref(''),batch=ref(0),rows=ref<Row[]>([]),selected=ref<Row|null>(null),error=ref(''),message=ref(''),busy=ref(false);
const sorts=ref<SortLevel[]>(saved.sorts||[]),templates=ref<string[]>(saved.templates||[]),match=ref(saved.match||'all'),pass=ref(saved.pass||'1');
const readyOptions=computed(()=>catalogue.value.metrics.filter(m=>/\/\d+$/.test(m.key)&&catalogue.value.readyModes.some(prefix=>m.key.startsWith(prefix))));
const pendingTemplates=computed(()=>{
  const ready=new Set(readyOptions.value.map(m=>m.key));
  return templates.value.filter(k=>!ready.has(k)).map(key=>({
    key,label:(catalogue.value.metrics.find(m=>m.key===key)?.label??key)+'（当前范围未齐）'
  }));
});
const teamOptions=computed(()=>[...pendingTemplates.value,...readyOptions.value]);
const resetDialog=ref<HTMLDialogElement|null>(null),resetting=ref(false);
const teamRefresh=ref(0);
const teamsOpen=ref(false),advanced=ref(!!sorts.value.length||!!templates.value.length);
const {enabled:motion,toggle:toggleMotion}=useMotion();
useTabLine(teamsOpen);
const rankedBy=ref('');
const searchBox=ref<HTMLInputElement>();
function focusSearch(e:KeyboardEvent){
  if(e.key!=='/'||e.ctrlKey||e.metaKey||e.altKey||selected.value||teamsOpen.value||
    document.querySelector('dialog[open]')||(e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]'))return;
  e.preventDefault();searchBox.value?.focus();
}
const activeLabel=computed(()=>catalogue.value.metrics.find(m=>m.key===metric.value)?.label||(metric.value==='speed/loose/1'?'散件一速':metric.value));
const metricOptions=computed(()=>{
  const items=catalogue.value.metrics, available=new Set(items.map(m=>m.key));
  const chosen=new Set([metric.value,...filters.value.map(f=>f.key),...sorts.value.map(s=>s.key)]);
  return [...items,...[...chosen].filter(key=>!available.has(key)).map(key=>({key,
    label:key==='speed/loose/1'?'散件一速':key+'（当前版本暂无结果）'}))];
});
const number=(v:number)=>v.toLocaleString('zh-CN');
const score=(v:number|null)=>v==null?'—':v.toFixed(2);
let rowsRev=0,timer:ReturnType<typeof setTimeout>|undefined;
async function get<T>(url:string,init?:RequestInit):Promise<T>{
  const res=await fetch(url,init);const data=await res.json();if(!res.ok)throw Error(data.error||'请求失败');return data;
}
function fail(e:unknown){error.value=e instanceof Error?e.message:String(e);}
async function refreshRows(){
  const rev=++rowsRev;
  const order=JSON.stringify([batch.value,metric.value,dir.value,sorts.value]);
  const q=new URLSearchParams({metric:metric.value,dir:dir.value,batch:String(batch.value),q:search.value});
  for(const s of sorts.value)q.append('then',JSON.stringify([s.key,s.dir]));
  for(const t of templates.value)q.append('template',t);
  q.set('match',match.value);q.set('pass',pass.value);
  for(const f of filters.value)if(f.min!==''||f.max!=='')q.append('filter',JSON.stringify([f.key,f.min===''?null:Number(f.min),f.max===''?null:Number(f.max)]));
  try{
    const data=await get<Row[]>('/api/accounts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify([...q])});
    if(rev===rowsRev){rows.value=data;rankedBy.value=order;error.value='';}
  }catch(e){if(rev===rowsRev){rows.value=[];fail(e);}}
}
let catalogueRev=0;
async function reload(){
  const rev=++catalogueRev,scope=batch.value;
  const data=await get<Catalog>('/api/catalogue?batch='+scope);
  if(rev!==catalogueRev||scope!==batch.value)return;
  catalogue.value=data;
  await refreshRows();
}
async function poll(){
  try{
    const j=await get<{running:boolean;message:string;report?:{added:number;updated:number;duplicates:number;calculated:number;errors:{file:string;message:string}[]}}>('/api/job');
    const wasRunning=busy.value;
    busy.value=j.running;
    // A completed job stays on the server until the next run. Don't replay stale successes on each visit.
    if(!wasRunning&&!j.running&&j.report&&!j.report.errors.length)return;
    if(j.running){message.value=j.message;timer=setTimeout(poll,700);}
    else if(j.report){const r=j.report;message.value=`新增 ${r.added}，更新 ${r.updated}，重复 ${r.duplicates}，新算基础分析 ${r.calculated}。`;teamRefresh.value++;await reload();
      if(r.errors.length)error.value=r.errors.map(e=>e.file+' · '+e.message).join('；');}
    else if(j.message){message.value=j.message;}
  }catch(e){busy.value=false;fail(e);}
}
async function rescan(){try{busy.value=true;error.value='';await get('/api/import',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});await poll();}catch(e){busy.value=false;fail(e);}}
async function confirmReset(){
  if(busy.value || resetting.value)return;
  resetting.value=true;
  error.value='';
  try {
    const result=await get<{message:string}>('/api/reset',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    rowsRev++;
    rows.value=[];
    catalogue.value={counts:{accounts:0,souls:0,full:0},metrics:[],readyModes:[],batches:[]};
    search.value='';batch.value=0;metric.value='speed/loose/1';dir.value='desc';filters.value=[];
    sorts.value=[];templates.value=[];advanced.value=false;teamsOpen.value=false;
    message.value=result.message;
    teamRefresh.value++;
    await reload();
  }catch(e){fail(e);}
  finally{resetDialog.value?.close();resetting.value=false;}
}
watch([search,metric,dir,filters,sorts,templates,match,pass],()=>{void refreshRows();localStorage.setItem('cbg-library/filter-v1',JSON.stringify({metric:metric.value,dir:dir.value,filters:filters.value,sorts:sorts.value,templates:templates.value,match:match.value,pass:pass.value}));},{deep:true});
let listScroll=0;
let trigger:HTMLElement|null=null;
function selectAccount(row:Row,event:MouseEvent){
  listScroll=window.scrollY;
  trigger=event.currentTarget as HTMLElement;
  changeAccount(trigger,async()=>{
    selected.value=row;
    await nextTick();
    window.scrollTo(0,0);
  });
}
function close(){
  if(!selected.value)return;
  changeAccount(trigger,async()=>{
    selected.value=null;
    teamRefresh.value++;
    await nextTick();
    trigger?.focus({preventScroll:true});
    window.scrollTo(0,listScroll);
    void reload().catch(fail);
  });
}
watch(batch,()=>{rowsRev++;rows.value=[];selected.value=null;void reload().catch(fail);});
onMounted(async()=>{window.addEventListener('keydown',focusSearch);try{await reload();await poll();}catch(e){fail(e);}});
onUnmounted(()=>{clearTimeout(timer);window.removeEventListener('keydown',focusSearch);});
</script>
<template>
<header class="mast">
  <div class="frame">
    <div class="brand"><img src="/crest.svg" alt="" width="38" height="38"><strong>御魂账号库</strong></div>
    <span class="local"><i></i>本地模式</span>
    <button class="plain motion-control" aria-label="界面动效" :aria-pressed="motion"
      :title="motion?'关闭动效':'开启动效'" @click="toggleMotion"><Icon :name="motion?'sparkles':'still'"/></button>
    <div v-if="!selected" class="actions">
      <button class="reset-link plain" :disabled="busy || resetting" aria-label="清空数据库" title="清空数据库" @click="resetDialog?.showModal()">
        <Icon name="trash"/><span>清空数据库</span>
      </button>
      <button class="primary" :disabled="busy || resetting" @click="rescan">
        <i v-if="busy" class="spinner"></i><Icon v-else name="add"/>{{busy?'正在处理…':'添加账号并计算'}}
      </button>
    </div>
    <button v-else class="back" @click="close"><Icon name="back"/>返回账号排行</button>
  </div>
</header>
<main v-show="!selected">
  <section class="hero" aria-label="当前库统计">
    <div class="moonlight" aria-hidden="true">
      <i class="comet"></i><i class="comet far"></i>
      <i v-for="n in 6" :key="n" class="glint"></i>
    </div>
    <div class="frame">
      <div class="kicker" aria-hidden="true">ACCOUNT OVERVIEW</div>
      <h1>账号总览</h1>
      <div class="totals">
        <div><span><Icon name="people"/>当前账号</span><strong>{{number(catalogue.counts.accounts)}}</strong></div>
        <div><span><Icon name="soul"/>御魂总数</span><strong>{{number(catalogue.counts.souls)}}</strong></div>
        <div><span><Icon name="star"/>六星 +15</span><strong>{{number(catalogue.counts.full)}}</strong></div>
      </div>
    </div>
  </section>
  <dialog ref="resetDialog" aria-labelledby="reset-title" aria-describedby="reset-scope" @cancel="resetting && $event.preventDefault()">
    <h2 id="reset-title">清空整个账号库？</h2>
    <p id="reset-scope">将永久删除全部 {{number(catalogue.counts.accounts)}} 个账号的库存、配装和分析结果，以及 {{number(catalogue.batches.length)}} 个历史批次。清空范围包含所有筛选条件之外的账号。</p>
    <p>原始 JSON 会保留在 <code>account_data</code> 目录中，可重新扫描并计算。</p>
    <div class="actions"><button autofocus :disabled="resetting" @click="resetDialog?.close()">取消</button>
      <button class="danger" :disabled="busy || resetting" @click="confirmReset">{{resetting?'正在清空…':'确认清空'}}</button></div>
  </dialog>
  <div class="frame board">
    <div v-if="message" class="notice" role="status">
      <i v-if="busy" class="spinner"></i><Icon v-else name="check"/>{{message}}
      <button v-if="!busy" aria-label="关闭通知" class="plain" @click="message=''"><Icon name="close"/></button>
    </div>
    <p v-if="error" role="alert" class="notice error">{{error}}</p>
    <section class="ranking">
      <div class="board-top">
        <nav ref="tabLine" class="tab-line" aria-label="账号库功能">
          <button :aria-pressed="!teamsOpen" @click="teamsOpen=false"><Icon name="rank"/>账号排行<span class="count">{{rows.length}}</span></button>
          <button :aria-pressed="teamsOpen" @click="teamsOpen=true"><Icon name="team"/>阵容计算</button>
        </nav>
        <div v-show="!teamsOpen" class="scope">
          <div class="searchbox">
            <Icon name="search"/><input ref="searchBox" v-model="search" type="search" aria-label="搜索账号、区服或商品编号" placeholder="账号、区服或编号">
            <kbd v-if="!search">/</kbd>
          </div>
          <label class="select-icon batch"><Icon name="data"/>
            <select v-model.number="batch" aria-label="数据范围"><option :value="0">当前账号库</option><option v-for="b in catalogue.batches" :key="b.id" :value="b.id">批次 {{b.id}} · {{b.accounts}} 个账号</option></select>
          </label>
        </div>
      </div>
      <section v-show="teamsOpen" class="batch-teams">
        <h2>一键预设 · 手动批量计算</h2>
        <Teams :refresh-token="teamRefresh" @refresh="reload"/>
      </section>
      <div v-show="!teamsOpen" class="rank-view">
        <div class="tools">
          <p v-if="catalogue.version!==catalogue.activeVersion" class="warning">历史版本 {{catalogue.version}} · 仅供查看</p>
          <div class="filters">
            <MetricPicker v-model="metric" title="排行指标" :options="metricOptions"/>
            <label class="select-icon"><Icon :name="dir==='desc'?'desc':'asc'"/>
              <select v-model="dir" aria-label="排序"><option value="desc">从高到低</option><option value="asc">从低到高</option></select>
            </label>
            <button class="add-filter" @click="filters.push({key:metric,min:'',max:''})"><Icon name="add"/>添加条件</button>
            <button class="plain advanced-toggle" :aria-expanded="advanced" aria-controls="advanced" @click="advanced=!advanced">
              <Icon name="filter"/><span class="desktop-label">阵容筛选与多级排序</span><span class="mobile-label">高级筛选</span>
              <span v-if="templates.length+sorts.length" class="count">{{templates.length+sorts.length}}</span><Icon name="down"/>
            </button>
          </div>
          <div v-for="(f,i) in filters" :key="i" class="conditions">
            <MetricPicker v-model="f.key" title="筛选指标" :options="metricOptions"/>
            <input aria-label="最低值" type="number" step="any" v-model="f.min" placeholder="最低值"><span>至</span>
            <input aria-label="最高值" type="number" step="any" v-model="f.max" placeholder="最高值">
            <button aria-label="移除条件" class="plain" @click="filters.splice(i,1)"><Icon name="close"/></button>
          </div>
          <p v-if="pendingTemplates.length" class="warning" role="status">已保留 {{pendingTemplates.length}} 个尚未算齐的阵容条件。仅匹配已有结果，未计算的模板不计为未达标。可补算、切换批次或取消勾选。</p>
          <Transition name="unfold">
          <div v-show="advanced" id="advanced" class="fold" :inert="!advanced">
            <section>
            <div class="controls"><TemplatePicker v-model="templates" :options="teamOptions"/>
              <label>匹配<select v-model="match"><option value="all">全部选中模板</option><option value="any">任一选中模板</option></select></label>
              <label>结论<select v-model="pass"><option value="1">配装达标</option><option value="0">未达标</option></select></label>
              <button @click="templates=[]">清除阵容条件</button>
            </div>
            <div v-for="(s,i) in sorts" :key="i" class="conditions">
              <MetricPicker v-model="s.key" :title="'第 '+(i+2)+' 排序指标'" :options="metricOptions"/>
              <select v-model="s.dir" aria-label="排序方向"><option value="asc">从低到高</option><option value="desc">从高到低</option></select>
              <button aria-label="移除排序" class="plain" @click="sorts.splice(i,1)"><Icon name="close"/></button>
            </div>
            <button :disabled="sorts.length>=2" @click="sorts.push({key:metric,dir:'desc'})"><Icon name="add"/>添加次级排序</button>
            </section>
          </div>
          </Transition>
        </div>
        <div class="tablewrap results">
          <table>
            <thead><tr><th>排名</th><th>账号 / 区服</th><th>挂牌价</th><th>御魂总数</th><th>六星 +15</th>
              <th :aria-sort="dir==='asc'?'ascending':'descending'">
                <button class="plain metric-sort" :title="activeLabel" @click="dir=dir==='asc'?'desc':'asc'"><span>{{activeLabel}}</span><Icon :name="dir==='asc'?'asc':'desc'"/></button>
              </th><th>操作</th>
            </tr></thead>
            <tbody :key="rankedBy">
              <tr v-for="(r,i) in rows" :key="r.snapshot_id">
                <td><span class="rank">{{i+1}}</span></td>
                <td><div class="identity"><AccountSeal :id="r.snapshot_id"/><div><b>{{r.name}}</b><small>{{r.server_name}}</small></div></div></td>
                <td class="price">{{r.price===null?'—':'¥ '+number(r.price/100)}}</td>
                <td><small>御魂总数</small>{{number(r.souls)}}</td>
                <td><small>六星 +15</small>{{number(r.full_souls)}}</td>
                <td :class="{numeric:r.value!==null}"><small>{{activeLabel}}</small>{{r.value===null?r.state:score(r.value)}}</td>
                <td><button class="go plain" :aria-label="'查看账号 '+r.name" @click="selectAccount(r,$event)">查看账号<Icon name="right"/></button></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="!rows.length && !error" class="empty-state">
          <Icon :name="catalogue.counts.accounts?'search':'data'"/>
          <p>{{catalogue.counts.accounts?'没有符合条件的账号。':'将 JSON 放入 account_data 后，点击「添加账号并计算」。'}}</p>
        </div>
      </div>
    </section>
    <footer v-if="catalogue.version" class="version">计算版本 · {{teamsOpen?catalogue.activeVersion:catalogue.version}}</footer>
  </div>
</main>
<AccountWorkspace v-if="selected" :key="selected.snapshot_id" :account="selected" :metric-key="metric"
  :version="catalogue.batches.find(b=>b.id===batch)?.version" @close="close"/>
</template>
