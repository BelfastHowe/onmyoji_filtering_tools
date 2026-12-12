import test from 'node:test';
import assert from 'node:assert/strict';
import {checkInventory,compareMetrics,matchSnapshot} from '../app/reference.ts';
import {engineSoul} from '../app/teamEngine.ts';
import {openLibrary} from '../app/library.ts';
import {presetKeys} from '../app/pveMean.ts';
import {rulesVersion} from '../app/versions.ts';

const soul={id:'a',suitId:300010,suit:'招财猫',pos:1,level:15,quality:6,
  main:['攻击',486],sub:{速度:17.123,暴击:3},fixed:['效果命中',8]};
const a=engineSoul(soul);
test('inventory comparison reports extra, missing and changed pieces with display tolerance',()=>{
  const ref=structuredClone(a);
  ref.random_attrs.reverse();
  ref.random_attrs[1].value=17.12;
  assert.equal(checkInventory([a],[ref]).matched,1);
  ref.single_attrs[0].value+=0.01;
  ref.random_attrs[1].value=17.13;
  const diff=checkInventory([a,{...a,id:'b'}],[ref,{...a,id:'c'}]);
  assert.deepEqual(diff.onlyLocal,['b']);
  assert.deepEqual(diff.onlyReference,['c']);
  assert.equal(diff.matched,0);
  assert.deepEqual(diff.attributes.map(d=>d.field),['random_attrs','single_attrs']);
});
test('match considers all UUIDs, never resolves a tie arbitrarily, and respects linked snapshots',t=>{
  const db=openLibrary(':memory:');t.after(()=>db.close());
  db.exec(`INSERT INTO listing(id,server,ordersn,name,server_name,url,captured) VALUES(1,'9','1','a','s','url',1);
    INSERT INTO snapshot VALUES(1,1,'a',1,1,0,x''),(2,1,'b',1,1,0,x'')`);
  const add=db.prepare("INSERT INTO soul VALUES(?,'a','招财猫',1,15,6,?)");
  add.run(1,JSON.stringify(soul));
  const gear=[{...a,id:'unknown'},a];
  assert.equal(matchSnapshot(db,gear).snapshot,1);
  add.run(2,JSON.stringify(soul));
  assert.throws(()=>matchSnapshot(db,gear),/多个快照/);
  assert.equal(matchSnapshot(db,gear,2).snapshot,2);
  assert.throws(()=>matchSnapshot(db,[a,a]),/重复/);
});
test('comparison detects a missing speed key, equal scores with different gear, means and independent secondary effects',async()=>{
  const ids=['1','2','3','4','5','6'];
  const engine={
    setStandardInventory(){},
    async pvePreview(){return presetKeys.map(k=>{
      const [name,suit,boss]=k.split('/');
      if(name==='inaba')return {hero:'因幡辉夜姬',sets:suit==='fire'?'火灵':'散件',value:null,ids:[]};
      if(name==='yue')return {hero:'不见岳',sets:'散件',value:null,ids:[]};
      return {hero:name,sets:suit+' + '+boss,value:100,ids};
    });},
    async referenceSpeed(){return {value:123,ids,secondary:75};}
  };
  const metrics=new Map([
    ['speed/hit/1',{ids:[...ids.slice(0,5),'7'],value:123}],
    ['secondary/speed/hit/1',{ids:[...ids.slice(0,5),'7'],value:77}],
    ['secondary/speed/resist/1',{ids,value:90}],
    ['pve-fast/'+rulesVersion+'/mean/须佐之男',{ids:[],value:99}]
  ]);
  const r=await compareMetrics(engine,[a],[soul],metrics);
  assert.equal(r.pve,26);assert.equal(r.means,8);assert.equal(r.secondary,15);
  assert.ok(r.missing.includes('speed/loose/1'));
  assert.equal(r.gearDifferences.length,1);
  assert.equal(r.gearDifferences[0].sameScore,true);
  assert.equal(r.differences.find(d=>d.key==='secondary/speed/hit/1').sameGear,false);
  assert.equal(r.differences.find(d=>d.key==='secondary/speed/resist/1').sameGear,true);
  assert.equal(r.differences.find(d=>d.key.endsWith('/mean/须佐之男')).reference,100);
});
