import test from 'node:test';
import assert from 'node:assert/strict';
import {speedMetrics,speedValue} from '../app/analysis.ts';
import {effectGain} from '../app/effects.ts';
import {soulSets} from '../app/soulSets.ts';

function piece(pos,id,suitId,effect,value,speed=12){
  return {pos,id,suitId,suit:soulSets[suitId].name,quality:6,level:15,
    main:pos===2?['速度',57]:pos===4?[effect,55]:pos===6?['生命加成',55]:['攻击',55],
    sub:{速度:speed,[effect]:value},fixed:null};
}
for(const [effect,kind,bonus] of [['效果命中','hit',300019],['效果抵抗','resist',300039]]){
  test(kind+' breaks full-speed ties by total effect with one two-piece bonus per set',()=>{
    const pool=Array.from({length:6},(_,i)=>[
      piece(i+1,'a'+i,300010,effect,5),piece(i+1,'b'+i,bonus,effect,i<2?4:0),
      piece(i+1,'c'+i,bonus,effect,30,11.9999)
    ]).flat();
    const key='speed/'+kind+'/1';
    const rows=speedMetrics(pool);
    const best=rows.find(r=>r.key===key);
    assert.equal(best.value,129);
    assert.deepEqual(best.ids,['b0','b1','a2','a3','a4','a5']);
    assert.equal(rows.find(r=>r.key==='secondary/'+key).value,55+28+15);
    assert.deepEqual(speedMetrics([...pool].reverse()).find(r=>r.key===key),best);
    const next=rows.find(r=>r.key==='speed/'+kind+'/2');
    assert.equal(new Set([...best.ids,...next.ids]).size,12);
  });
}
test('hit with forced four-piece set agrees with independent enumeration over all positions',()=>{
  let seed=521;
  const roll=n=>((seed=Math.imul(seed,1664525)+1013904223>>>0)%n);
  for(let trial=0;trial<30;trial++){
    const slots=Array.from({length:6},(_,i)=>[300010,300019,300010].map((id,j)=>({
      ...piece(i+1,i+'-'+j,id,'效果命中',roll(6),roll(2)),fixed:j===2?['效果命中',2]:null
    })));
    let speed=-Infinity,hit=-Infinity;
    function visit(gear){
      if(gear.length<6){for(const s of slots[gear.length])visit([...gear,s]);return;}
      if(gear.filter(s=>s.suit==='招财猫').length<4)return;
      const v=gear.reduce((n,s)=>n+speedValue(s),0),h=effectGain(gear,'效果命中');
      if(v>speed||v===speed&&h>hit){speed=v;hit=h;}
    }
    visit([]);
    const rows=speedMetrics(slots.flat()),key='speed/hit-set/招财猫';
    assert.equal(rows.find(r=>r.key===key).value,speed);
    assert.equal(rows.find(r=>r.key==='secondary/'+key).value,hit);
  }
});
