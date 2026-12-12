import test from 'node:test';
import assert from 'node:assert/strict';
import { pveAnalysis } from '../app/pve.ts';

test('attack presets agree with brute force under speed, crit and set constraints', () => {
  let seed = 71153;
  function roll(max) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor(seed / 4294967296 * max);
  }
  const cases = [
    ['天照', 3886, 119, 160, 158, '狂骨', '鬼灵歌伎', true, true, true],
    ['玉藻前', 3350, 110, 160, 128, '破势', '荒骷髅', false, false, true],
    ['须佐之男', 4154, 112, 150, 0, '隐念', '鬼灵歌伎', true, true, true],
    ['须佐之男', 4154, 112, 150, 0, '破势', '土蜘蛛', false, false, false],
  ];
  const totals = [0, 0];
  for (const [hero, attack, speed, cd, minSpeed, four, boss, atkSet, speed2, attack6] of cases) {
    for (let trial = 0; trial < 32; trial++) {
      const slots = Array.from({ length: 6 }, (_, i) => [four, four, boss, boss].map((suit, j) => {
        const pos = i + 1;
        const main = [['攻击', 486], roll(3) === 0 ? ['速度', 57] : ['攻击加成', 55],
          ['防御', 104], ['攻击加成', 55], ['生命', 2052],
          [['暴击', 55], ['暴击伤害', 89], ['攻击加成', 55]][roll(3)]][i];
        const sub = { 攻击加成:roll(1500)/100, 暴击:roll(1800)/100, 暴击伤害:roll(2200)/100, 速度:roll(1200)/100 };
        return { id:pos+'-'+j, pos, level:15, quality:6, suit, main, sub, fixed:suit===boss ? ['暴击',6] : null };
      }));
      let expected = null;
      function enumerate(i, parts, atkRate, flat, crit, damage, spd) {
        if (parts > 4 || parts + (6-i) < 4) return;
        if (i === 6) {
          if (crit + 1e-9 < 100 || spd + 1e-9 < minSpeed) return;
          expected = Math.max(expected ?? 0, (attack*(1+atkRate/100)+flat)*damage/100);
          return;
        }
        for (const piece of slots[i]) {
          const [label, main] = piece.main;
          if (i === 1 && !speed2 && label === '速度') continue;
          if (i === 5 && !attack6 && label === '攻击加成') continue;
          const gain = key => (piece.sub[key] || 0) + (label === key ? main : 0) +
            (piece.fixed?.[0] === key ? piece.fixed[1] : 0);
          enumerate(i+1, parts+Number(piece.suit === four), atkRate+gain('攻击加成'), flat+gain('攻击'),
            crit+gain('暴击'), damage+gain('暴击伤害'), spd+gain('速度'));
        }
      }
      enumerate(0, 0, atkSet ? 15 : 0, 0, atkSet ? 12 : 27, cd, speed);
      const key = ['pve',hero,four,boss].join('/');
      const got = pveAnalysis(slots.flat()).find(r=>r.key===key);
      assert.equal(got.value === null, expected === null, key+' trial '+trial);
      if (expected !== null) assert.ok(Math.abs(got.value-expected) < 1e-6, key+' trial '+trial);
      totals[Number(expected !== null)]++;
    }
  }
  assert.ok(totals.every(count=>count>0));
});
