import type { DatabaseSync } from 'node:sqlite';

// Called in the schema transaction. Timings have no lifetime outside their snapshot.
export function ensureTimingTable(db:DatabaseSync){
  const fk=db.prepare("SELECT on_delete FROM pragma_foreign_key_list('pve_timing') WHERE [from]='snapshot_id' AND [table]='snapshot'").get();
  if(fk?.on_delete==='CASCADE')return;
  if(fk)db.exec('ALTER TABLE pve_timing RENAME TO pve_timing_old');
  db.exec(`CREATE TABLE pve_timing(
    snapshot_id INTEGER NOT NULL REFERENCES snapshot(id) ON DELETE CASCADE, version TEXT NOT NULL,
    key TEXT NOT NULL, ms REAL NOT NULL CHECK(ms>=0), PRIMARY KEY(snapshot_id,version,key)) WITHOUT ROWID`);
  if(fk)db.exec(`INSERT INTO pve_timing(snapshot_id,version,key,ms)
    SELECT snapshot_id,version,key,ms FROM pve_timing_old;
    DROP TABLE pve_timing_old;`);
}

// A bare prefix stores elapsed time for the full set of presets, including setup.
export function saveTimings(db:DatabaseSync,id:number,version:string,prefix:string,elapsed:number,times:Map<string,number>) {
  const put=db.prepare('INSERT OR REPLACE INTO pve_timing(snapshot_id,version,key,ms) VALUES(?,?,?,?)');
  put.run(id,version,prefix,elapsed);
  for(const [key,ms] of times)put.run(id,version,key,ms);
}
