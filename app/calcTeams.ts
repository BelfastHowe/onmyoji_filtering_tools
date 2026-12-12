import {openLibrary} from './library.ts';
import {queueTeams,startTeamPool,teamProgress} from './teamJobs.ts';
import {teamMode,teamModes} from './teamModes.ts';
const mode=teamMode(process.argv[2]||teamModes[0]);
const db=openLibrary();
try{
  queueTeams(db,mode,true);
  const pool=startTeamPool(db,mode);
  process.once('SIGINT',()=>{void pool.pause();});
  await pool.done;
  const rows=teamProgress(db,mode);console.log(rows);
  if(rows.some(r=>r.status==='出错'))process.exitCode=1;
}finally{db.close();}
