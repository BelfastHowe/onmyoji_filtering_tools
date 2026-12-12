import type {Soul} from './domain.ts';
import {soulSets} from './soulSets.ts';

type Effect='效果命中'|'效果抵抗';
function piece(s:Soul,effect:Effect){
  return (s.sub[effect]??0)+(s.main[0]===effect?parseFloat(String(s.main[1])):0)+
    (s.fixed?.[0]===effect?parseFloat(String(s.fixed[1])):0);
}
function hasBonus(id:number,effect:Effect){return soulSets[id]?.two===effect+'15%';}
export function effectGain(souls:Soul[],effect:Effect){
  const counts=new Map<number,number>();let total=0;
  for(const s of souls){
    total+=piece(s,effect);
    counts.set(s.suitId,(counts.get(s.suitId)??0)+1);
  }
  for(const [id,count] of counts)if(count>=2 && hasBonus(id,effect))total+=15;
  return total;
}

// All choices in a slot already have the same maximal speed. A group can occupy
// any subset of its slots, so we need at most 64 states even for a six-way tie.
export function bestEffect(slots:Soul[][],effect:Effect){
  if(slots.every(list=>list.length===1))return slots.map(list=>list[0]);
  const groups=new Map<number,Soul[]>();
  for(const list of slots)for(const s of list){
    const id=hasBonus(s.suitId,effect)?s.suitId:0;
    let group=groups.get(id);
    if(!group){group=Array(6);groups.set(id,group);}
    const prev=group[s.pos-1];
    if(!prev||piece(s,effect)>piece(prev,effect))group[s.pos-1]=s;
  }
  type State={gear:Soul[];score:number;order:string};
  let dp=new Map<number,State>([[0,{gear:[],score:0,order:''}]]);
  for(const group of groups.values()){
    const next=new Map(dp);
    const available=group.reduce((mask,s)=>mask|(1<<(s.pos-1)),0);
    for(let mask=available;mask;mask=(mask-1)&available){
      const chosen=group.filter(s=>mask&(1<<(s.pos-1)));
      const gain=effectGain(chosen,effect);
      for(const [filled,old] of dp){
        if(mask&filled)continue;
        const key=mask|filled,prev=next.get(key),score=old.score+gain;
        if(prev&&score<prev.score)continue;
        const gear=old.gear.slice();
        for(const s of chosen)gear[s.pos-1]=s;
        const order=gear.map(s=>s.id).join('\0');
        if(!prev||score>prev.score||order<prev.order)next.set(key,{gear,score,order});
      }
    }
    dp=next;
  }
  return dp.get(63)!.gear;
}
