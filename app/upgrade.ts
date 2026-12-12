import type {DatabaseSync} from 'node:sqlite';
import {speedMetrics} from './analysis.ts';
import {analysisVersion,legacyRelease,legacyVersion,release,releaseId,type Release} from './versions.ts';

export function releaseFor(db:DatabaseSync,version:string):Release|undefined{
  if(version===analysisVersion)return release;
  if(version===legacyVersion)return legacyRelease;
  const row=db.prepare('SELECT spec FROM calc_release WHERE version=?').get(version);
  return row?JSON.parse(String(row.spec)):undefined;
}

// Called inside openLibrary's transaction. Register last so an interrupted migration
// never makes an unfinished release visible. Original rows remain tied to old batches.
export function registerRelease(db:DatabaseSync,next:Release=release){
  db.exec('CREATE TABLE IF NOT EXISTS calc_release(version TEXT PRIMARY KEY,spec TEXT NOT NULL)');
  const version=releaseId(next);
  if(db.prepare('SELECT 1 FROM calc_release WHERE version=?').get(version))return;
  const add=db.prepare('INSERT INTO calc_release VALUES(?,?)');
  if(!db.prepare('SELECT 1 FROM calc_release LIMIT 1').get())add.run(legacyVersion,JSON.stringify(legacyRelease));
  const prior=db.prepare('SELECT version,spec FROM calc_release ORDER BY rowid DESC LIMIT 1').get()!;
  const old=String(prior.version), previous:Release=JSON.parse(String(prior.spec));
  const sameRules=previous.rules===next.rules;
  const copyMetrics=db.prepare(`INSERT INTO metric SELECT snapshot_id,?,key,label,value,ids
    FROM metric WHERE version=? AND key GLOB ?`);
  const copyPve=(prefix:string)=>{
    copyMetrics.run(version,old,prefix+'*');
    db.prepare(`INSERT INTO pve_timing SELECT snapshot_id,?,key,ms FROM pve_timing
      WHERE version=? AND key GLOB ?`).run(version,old,prefix+'*');
  };
  copyMetrics.run(version,old,'inventory/*');
  if(previous.local===next.local)copyPve('pve/');
  if(previous.speed===next.speed){
    copyMetrics.run(version,old,'speed/*');
    copyMetrics.run(version,old,'secondary/speed/*');
  }else{
    const get=db.prepare('SELECT data FROM soul WHERE snapshot_id=? ORDER BY uuid');
    const insert=db.prepare('INSERT INTO metric VALUES(?,?,?,?,?,?)');
    for(const {snapshot_id:id} of db.prepare('SELECT snapshot_id FROM analysis WHERE version=?').all(old)){
      const souls=get.all(id).map(r=>JSON.parse(String(r.data)));
      for(const m of speedMetrics(souls))insert.run(id,version,m.key,m.name,m.value,JSON.stringify(m.ids));
    }
  }
  db.prepare('INSERT INTO analysis SELECT snapshot_id,?,stats FROM analysis WHERE version=?').run(version,old);
  if(sameRules&&previous.fast===next.fast)copyPve('pve-fast/'+next.rules+'/');
  if(sameRules&&previous.team===next.team&&previous.templates===next.templates){
    copyMetrics.run(version,old,'team/'+next.rules+'/*');
    db.prepare(`INSERT INTO team_job(snapshot_id,rules,version,mode,scene,template,config,status,result,error,elapsed)
      SELECT snapshot_id,rules,?,mode,scene,template,config,
        CASE WHEN status IN ('运行中','待算') THEN '已暂停' ELSE status END,result,error,elapsed
      FROM team_job WHERE version=? AND rules=?`).run(version,old,next.rules);
  }
  add.run(version,JSON.stringify(next));
}
