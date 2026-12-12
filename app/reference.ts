import type { DatabaseSync } from 'node:sqlite';
import {speedAnalysis} from './analysis.ts';
import type {Soul} from './domain.ts';
import {engineSoul,type createTeamEngine} from './teamEngine.ts';
import {bossSets,fourSets} from './pve.ts';
import {combinations,presetKeys,previewKey} from './pveMean.ts';
import {rulesVersion} from './versions.ts';
import {soulSets} from './soulSets.ts';

type Piece=ReturnType<typeof engineSoul>;
type Attr=Piece['base_attr'];
type Engine=Pick<ReturnType<typeof createTeamEngine>,'setStandardInventory'|'pvePreview'|'referenceSpeed'>;
type Result={value:number|null;ids:string[]};
type MetricKind='speed'|'pve'|'means'|'secondary';
const absolute=new Set(['Speed','Hp','Defense','Attack']);

function sameAttributes(a:Attr[],b:Attr[]){
  if(!Array.isArray(b)||a.length!==b.length)return false;
  const ordered=(items:Attr[])=>[...items].sort((x,y)=>x.type.localeCompare(y.type)||x.value-y.value);
  const ref=ordered(b);
  return ordered(a).every((v,i)=>v.type===ref[i].type&&Number.isFinite(ref[i].value)&&
    Math.abs(v.value-ref[i].value)<=(absolute.has(v.type)?0.005001:0.00005001));
}
export function checkInventory(local:Piece[],reference:Piece[]){
  const items=new Map(local.map(s=>[s.id,s]));
  const onlyReference:string[]=[];
  const attributes:{id:string;field:string;local:unknown;reference:unknown}[]=[];
  let matched=0;
  for(const ref of reference){
    const piece=items.get(ref.id);
    if(!piece){onlyReference.push(ref.id);continue;}
    items.delete(ref.id);
    const before=attributes.length;
    for(const field of ['suit_id','pos','level','quality','base_attr','random_attrs','single_attrs'] as const){
      const equal=field==='base_attr'?sameAttributes([piece[field]],[ref[field]]):
        field==='single_attrs'||field==='random_attrs'?sameAttributes(piece[field],ref[field]):piece[field]===ref[field];
      if(!equal)attributes.push({id:piece.id,field,local:piece[field],reference:ref[field]});
    }
    if(before===attributes.length)matched++;
  }
  return {local:local.length,reference:reference.length,matched,onlyLocal:[...items.keys()],onlyReference,attributes};
}

export function matchSnapshot(db:DatabaseSync,gear:Piece[],sourceSnapshot?:number){
  if(!Array.isArray(gear)||!gear.length||gear.some(g=>!g?.id)||new Set(gear.map(s=>s.id)).size!==gear.length)
    throw Error('参考库存为空或包含无效、重复的御魂 ID');
  // A source digest identifies a snapshot even when conversion changed some items.
  // Otherwise rank by common UUIDs and attributes, refusing unresolved ties.
  const candidates=sourceSnapshot?[{id:sourceSnapshot}]:db.prepare(`WITH hits AS (
    SELECT snapshot_id id,count(*) n FROM soul WHERE uuid IN (SELECT value FROM json_each(?)) GROUP BY snapshot_id)
    SELECT id FROM hits WHERE n=(SELECT max(n) FROM hits)`).all(JSON.stringify(gear.map(s=>s.id)));
  const read=db.prepare('SELECT data FROM soul WHERE snapshot_id=? ORDER BY uuid');
  const ranked=candidates.map(({id})=>{
    const souls:Soul[]=read.all(id).map(r=>JSON.parse(String(r.data)));
    return {snapshot:Number(id),souls,inventory:checkInventory(souls.map(engineSoul),gear)};
  }).sort((a,b)=>b.inventory.matched-a.inventory.matched||a.inventory.onlyLocal.length-b.inventory.onlyLocal.length);
  const [first,second]=ranked;
  if(!first)throw Error('没有共同 UUID，无法关联快照');
  if(second&&first.inventory.matched===second.inventory.matched&&first.inventory.onlyLocal.length===second.inventory.onlyLocal.length)
    throw Error('多个快照同样匹配，请用 ref-原文件哈希.json 指定来源');
  return first;
}

export async function compareMetrics(engine:Engine,gear:Piece[],souls:Soul[],metrics:Map<string,Result>){
  const counts={pve:0,means:0,speed:0,secondary:0};
  const missing:string[]=[],differences:{key:string;local:number|null;reference:number|null;sameGear?:boolean}[]=[];
  const gearDifferences:{key:string;local:string[];reference:string[];sameScore:boolean}[]=[];
  let identicalGear=0;
  function compare(kind:MetricKind,key:string,value:number|null,ids?:string[]){
    counts[kind]++;
    const local=metrics.get(key);
    if(!local){missing.push(key);return;}
    const sameScore=local.value===value||(local.value!=null&&value!=null&&Math.abs(local.value-value)<=1e-5);
    const sameGear=ids?JSON.stringify([...local.ids].sort())===JSON.stringify([...ids].sort()):undefined;
    if(!sameScore)differences.push({key,local:local.value,reference:value,sameGear});
    // A secondary metric describes the same build as its speed row.
    if(ids&&kind!=='secondary'){
      if(!sameGear)gearDifferences.push({key,local:local.ids,reference:ids,sameScore});
      else if(ids.length===6)identicalGear++;
    }
  }
  const prefix='pve-fast/'+rulesVersion+'/';
  engine.setStandardInventory(gear);
  const values=new Map<string,number|null>();
  for(const r of await engine.pvePreview()){
    const key=previewKey(r);
    values.set(key,r.value);
    compare('pve',prefix+key,r.value,r.ids);
  }
  if(presetKeys.some(key=>!values.has(key)))throw Error('魔方参考预设不完整，无法计算均值');
  const mean=(keys:string[])=>keys.reduce((sum,k)=>sum+(values.get(k)??0),0)/keys.length;
  for(const set of fourSets)compare('means',prefix+'mean/'+set,mean(bossSets.map(b=>'须佐之男/'+set+'/'+b)));
  compare('means',prefix+'mean/须佐之男',mean(combinations));
  // Derive expected keys from the inventory, never from the rows under test.
  const keys=new Set(speedAnalysis(souls).map(r=>r.key));
  for(const piece of gear){
    const name=soulSets[piece.suit_id]?.name;
    if(name)keys.add('speed/set/'+name);
  }
  const used=new Map<string,string[]>();
  for(const key of [...keys].sort()){
    const [,kind,suit]=key.split('/'), ranked=!kind.endsWith('set');
    const fourth=kind.startsWith('hit')?'EffectHitRate':kind==='resist'?'EffectResistRate':'';
    const excludes=ranked?(used.get(kind)??[]):[];
    const r=await engine.referenceSpeed(ranked?'':suit,fourth,kind==='hit-set'?'HpRate':'',excludes);
    if(ranked)used.set(kind,[...excludes,...r.ids]);
    compare('speed',key,r.value,r.ids);
    if(fourth)compare('secondary','secondary/'+key,r.secondary,r.ids);
  }
  return {...counts,missing,differences,gearDifferences,identicalGear};
}
