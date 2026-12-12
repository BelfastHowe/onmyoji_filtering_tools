<script setup lang="ts">
import {computed,nextTick,ref} from 'vue';
import Icon from './Icon.vue';
import {dismiss} from './motion';

const props=defineProps<{options:{key:string;label:string}[];title:string}>();
const choice=defineModel<string>({required:true});
const current=computed(()=>props.options.find(m=>m.key===choice.value)?.label??choice.value);
const popup=ref<HTMLDialogElement>(),search=ref<HTMLInputElement>();
const query=ref(''),category=ref(''),opened=ref(false);
const categories=[['','全部'],['speed','一速'],['secondary','同速副属性'],['pve','本地 PVE'],['pve-fast','快速 PVE'],['inventory','库存'],['team','阵容']];
const groups=computed(()=>{
  const keys=new Set(props.options.map(m=>m.key.split('/')[0]));
  return categories.filter(([k])=>!k||keys.has(k));
});
const visible=computed(()=>{
  const words=query.value.toLowerCase().trim().split(/\s+/);
  return props.options.filter(m=>(!category.value||m.key.startsWith(category.value+'/'))&&
    words.every(w=>m.label.toLowerCase().includes(w)));
});
async function open(){
  category.value='';query.value='';opened.value=true;
  await nextTick();
  popup.value?.showModal();
  search.value?.focus();
  popup.value?.querySelector('[aria-current]')?.scrollIntoView({block:'center'});
}
function confirmQuery(e:KeyboardEvent){
  if(e.isComposing||!visible.value.length)return;
  e.preventDefault();
  choose(visible.value[0].key);
}
function choose(key:string){choice.value=key;void dismiss(popup.value);}
</script>
<template>
  <div class="metric-picker">
    <button class="metric-trigger" :title="current" aria-haspopup="dialog" @click="open">
      <span>{{title}}</span><b>{{current}}</b><Icon name="down"/>
    </button>
    <dialog ref="popup" :aria-label="title" @close="opened=false" @cancel.prevent="dismiss(popup)" @click.self="dismiss(popup)">
      <section v-if="opened">
        <header><h2>{{title}}</h2><button aria-label="关闭" class="plain" @click="dismiss(popup)"><Icon name="close"/></button></header>
        <div class="searchbox">
          <Icon name="search"/><input ref="search" v-model="query" type="search" aria-label="搜索指标" placeholder="搜索式神、套装或指标" autofocus
            @keydown.enter="confirmQuery">
        </div>
        <div class="segments"><button v-for="[k,label] in groups" :key="k" :aria-pressed="category===k" @click="category=k">{{label}}</button></div>
        <div class="metric-list" :key="category+query">
          <button v-for="m in visible" :key="m.key" :aria-current="choice===m.key?'true':undefined" @click="choose(m.key)">
            {{m.label}}<Icon v-if="choice===m.key" name="check"/>
          </button>
          <p v-if="!visible.length" class="empty-state">没有匹配的指标</p>
        </div>
      </section>
    </dialog>
  </div>
</template>
<style scoped>
.metric-picker{min-width:0}
.metric-trigger{width:100%;min-width:0;justify-content:flex-start;gap:12px}
.metric-trigger span{color:var(--muted);font-size:13px;flex:none;border-right:1px solid var(--edge);padding-right:12px}
.metric-trigger b{font-weight:500;text-align:left;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;flex:1}
.metric-trigger .icon{color:var(--muted);width:15px}
dialog{width:min(600px,95vw);padding:0}
section{display:flex;flex-direction:column;max-height:85dvh;padding:20px;gap:14px}
header,.metric-list button{display:flex;justify-content:space-between;align-items:center}
.segments{margin:0}
.segments button{font-size:13px;padding:4px 9px}
.metric-list{overflow:auto;overscroll-behavior:contain;height:355px}
.metric-list button{border:0;width:100%;text-align:left;padding:10px 12px;background:none}
.metric-list button:hover,.metric-list [aria-current]{background:var(--selected);color:var(--accent)}
.metric-list button:focus-visible{outline-offset:-2px}
</style>
