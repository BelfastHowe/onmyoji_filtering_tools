import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join,resolve,basename} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {defaultDB} from './library.ts';
import {analysisVersion,legacyVersion,rulesVersion} from './versions.ts';
import {decode,hash} from './domain.ts';
import {engineSoul,createTeamEngine} from './teamEngine.ts';
import {compareMetrics,matchSnapshot} from './reference.ts';

const args=process.argv.slice(2);
const input=args.find(arg=>!arg.startsWith('--'));
const original=args.includes('--original'),local=args.includes('--local'),strict=args.includes('--strict');
if(!input||args.some(a=>a!==input&&!['--original','--local','--strict'].includes(a)))
  throw Error('用法：node app/compareReference.ts 文件或目录 [--original] [--local] [--strict]');
const path=resolve(input);
const files=statSync(path).isDirectory()?readdirSync(path,{withFileTypes:true})
  .filter(f=>f.isFile()&&/\.json$/i.test(f.name)&&/^ref-/i.test(f.name)!==local).map(f=>join(path,f.name)).sort():[path];
if(!files.length)throw Error(local?'目录中没有原始 JSON':'目录中没有 ref-*.json。可用 --local 离线复核原始 JSON');

function localGear(bytes:Buffer){
  const data=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
  const desc=(data.equip??data.equip_data)?.equip_desc;
  const byId=new Map(decode(bytes,0).souls.map(s=>[s.id,s]));
  const inventory=(typeof desc==='string'?JSON.parse(desc):desc).inventory;
  return Object.keys(inventory).map(id=>engineSoul(byId.get(id)!));
}
const db=new DatabaseSync(defaultDB,{readOnly:true});
const summary={files:files.length,compared:0,errors:0,inventoryDifferences:0,missing:0,differences:0,gearDifferences:0};
try{
  const engine=createTeamEngine(original);
  const upgraded=!!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='calc_release'").get();
  const version=upgraded?analysisVersion:legacyVersion;
  for(const file of files){
    try{
      const bytes=readFileSync(file);
      const gear=local?localGear(bytes):JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,'')).data?.hero_equips;
      const digest=local?hash(bytes):/^ref-([0-9a-f]{64})\.json$/i.exec(basename(file))?.[1]?.toLowerCase();
      const linked=digest&&db.prepare('SELECT snapshot_id FROM source WHERE hash=?').get(digest)?.snapshot_id;
      if(local&&!linked)throw Error('原始 JSON 尚未导入，请先添加账号');
      const {snapshot,souls,inventory}=matchSnapshot(db,gear,linked?Number(linked):undefined);
      const metrics=new Map(db.prepare('SELECT key,value,ids FROM metric WHERE snapshot_id=? AND version=?').all(snapshot,version)
        .map(r=>[String(r.key),{value:r.value===null?null:Number(r.value),ids:JSON.parse(String(r.ids)) as string[]}]));
      const report=await compareMetrics(engine,gear,souls,metrics);
      if(inventory.matched!==inventory.local||inventory.matched!==inventory.reference)summary.inventoryDifferences++;
      summary.compared++;
      summary.missing+=report.missing.length;
      summary.differences+=report.differences.length;
      summary.gearDifferences+=report.gearDifferences.length;
      console.log(JSON.stringify({file:basename(file),snapshot,version,rulesVersion,original,local,inventory,...report}));
    }catch(error){
      summary.errors++;
      console.error(JSON.stringify({file:basename(file),error:error instanceof Error?error.message:String(error)}));
    }
  }
  console.log(JSON.stringify({summary}));
  if(summary.errors||(strict&&(summary.inventoryDifferences||summary.missing||summary.differences||summary.gearDifferences)))process.exitCode=1;
}finally{db.close();}
