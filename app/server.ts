import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { Worker } from 'node:worker_threads';
import { openLibrary, resetLibrary, type ImportReport } from './library.ts';
import { accounts, catalogue, inventory, snapshotDetail } from './queries.ts';
import { completedTeamModes,overallTeamProgress,pauseTeamMode,queueTeams,recoverTeamWorkers,startTeamPool,teamDetails,teamProgress } from './teamJobs.ts';
import {teamMode,teamModes,type TeamMode} from './teamModes.ts';
import {cpuInfo} from './parallelism.ts';
import { analysisVersion } from './versions.ts';
import {inventoryReport} from './inventoryReport.ts';

// Workers load the current files from disk, while this process keeps its imported modules.
function backendRevision(){
  const hash=createHash('sha256');
  for(const name of readdirSync(import.meta.dirname).filter(n=>n.endsWith('.ts')).sort()){
    hash.update(name).update(readFileSync(resolve(import.meta.dirname,name)));
  }
  return hash.digest('hex');
}
const loadedRevision=backendRevision();
const needsRestart=()=>loadedRevision!==backendRevision();
const restartMessage='账号库代码已更新，请重新运行「启动账号库.cmd」或重启本地服务后再试。';
const db=openLibrary();
const dist=resolve(import.meta.dirname,'../dist');
const port=Number(process.env.CBG_PORT || 4317);
let teamPool:ReturnType<typeof startTeamPool>|undefined;
let runningMode:TeamMode|undefined;
let teamError='';
function enabledModes(){
  return db.prepare('SELECT mode FROM team_control WHERE paused=0 ORDER BY rowid').all().map(row=>teamMode(row.mode));
}
function scheduleTeams(){
  if(teamPool||job.running)return;
  const mode=enabledModes().find(m=>{
    const progress=teamProgress(db,m);
    return progress.some(r=>r.status==='待算')&&!progress.some(r=>r.status==='运行中');
  });
  if(!mode)return;
  if(needsRestart()){teamError=restartMessage;return;}
  runningMode=mode;
  teamPool=startTeamPool(db,mode);
  void teamPool.done.catch(e=>{
    teamError=String(e);
    pauseTeamMode(db,mode);
  }).finally(()=>{teamPool=undefined;runningMode=undefined;scheduleTeams();});
}
let job: {running:boolean;message:string;report?:ImportReport}={running:false,message:''};
const mime: Record<string,string>={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp'};
const server=createServer(async (req,res)=>{
  function send(status:number, data:unknown) {
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify(data));
  }
  try {
    const host=req.headers.host;
    if(!host || ![`127.0.0.1:${port}`,`localhost:${port}`].includes(host)) return send(403,{error:'仅允许本机访问'});
    const url=new URL(req.url || '/', 'http://'+host);
    if(req.method==='POST'){
      if(req.headers.origin!=='http://'+host || req.headers['content-type']!=='application/json')return send(403,{error:'请求来源无效'});
      if(url.pathname==='/api/restart-if-updated'){
        if(!needsRestart())return send(200,{restarting:false});
        if(job.running||teamPool)return send(409,{error:'请等待导入完成或暂停阵容计算后，再重新启动账号库。'});
        server.close(()=>db.close());
        return send(200,{restarting:true});
      }
      const startsTeam=url.pathname==='/api/teams'&&url.searchParams.get('action')==='start';
      if((startsTeam||url.pathname==='/api/import'||url.pathname==='/api/reset')&&needsRestart()){
        return send(409,{error:restartMessage});
      }
    }
    if(url.pathname==='/api/teams'){
      const mode=teamMode(url.searchParams.get('mode')||teamModes[0]);
      const snapshot=url.searchParams.has('snapshot')?Number(url.searchParams.get('snapshot')):undefined;
      if(snapshot!==undefined&&(!Number.isSafeInteger(snapshot)||snapshot<1))return send(400,{error:'无效的账号快照'});
      const version=url.searchParams.get('version')||analysisVersion;
      if(req.method==='POST'){
        if(url.searchParams.get('action')==='pause'){
          if(snapshot!==undefined)return send(400,{error:'请在主页暂停整个模式'});
          pauseTeamMode(db,mode);
          if(teamPool && runningMode===mode)await teamPool.pause();
        }else if(url.searchParams.get('action')==='start'){
          if(version!==analysisVersion)return send(400,{error:'该历史计算版本只支持查看'});
          queueTeams(db,mode,true,snapshot);teamError='';scheduleTeams();
        }else return send(400,{error:'未知阵容操作'});
      }else if(req.method!=='GET')return send(405,{error:'不支持该操作'});
      return send(200,{rows:teamProgress(db,mode,snapshot,version),overall:url.searchParams.has('overall')?overallTeamProgress(db):undefined,
        cpu:cpuInfo(),threads:runningMode===mode?teamPool?.threads??0:0,canCalculate:version===analysisVersion,
        paused:!!db.prepare('SELECT paused FROM team_control WHERE mode=?').get(mode)?.paused,error:teamError});
    }
    if(req.method==='POST' && ['/api/import','/api/reset'].includes(url.pathname)) {
      if(job.running) return send(409,{...job,error:'正在导入或计算，请在任务完成后再试。'});
      if(url.pathname==='/api/reset') {
        if(teamPool||db.prepare("SELECT id FROM team_job WHERE status='运行中' LIMIT 1").get())return send(409,{error:'请先暂停阵容计算，再清空数据库。'});
        resetLibrary(db);
        job={running:false,message:'账号库已清空。'};
        return send(200,job);
      }
      job={running:true,message:'开始读取 account_data'};
      let worker:Worker;
      try{
        if(teamPool)await teamPool.pause();
        worker=new Worker(new URL('./import.ts',import.meta.url));
      }catch(e){job.running=false;scheduleTeams();throw e;}
      worker.on('message',msg=>{if(msg.report)job.report=msg.report; if(msg.message)job.message=msg.message;});
      worker.on('error',err=>{job.message=err.message;});
      worker.on('exit',code=>{
        job.running=false;
        if(!code){
          job.message='处理完成';
        }
        scheduleTeams();
      });
      return send(202,job);
    }
    // Long UTF-8 filter lists can exceed Node's HTTP request-line limit.
    if(req.method==='POST' && url.pathname==='/api/accounts'){
      let body='';
      req.setEncoding('utf8');
      for await(const chunk of req){
        body+=chunk;
        if(body.length>1024*1024)return send(413,{error:'筛选条件过长，请减少条件后重试'});
      }
      return send(200,accounts(db,new URLSearchParams(JSON.parse(body))));
    }
    if(req.method!=='GET')return send(405,{error:'不支持该操作'});
    if(url.pathname==='/api/job')return send(200,job);
    if(url.pathname==='/api/catalogue'){
      const batch=Number(url.searchParams.get('batch')||0);
      return send(200,{...catalogue(db,batch),readyModes:completedTeamModes(db,batch),needsRestart:needsRestart()});
    }
    if(url.pathname==='/api/accounts')return send(200,accounts(db,url.searchParams));
    const report=/^\/api\/snapshots\/(\d+)\/report$/.exec(url.pathname);
    if(report)return send(200,inventoryReport(db,Number(report[1]),url.searchParams));
    const teams=/^\/api\/snapshots\/(\d+)\/teams$/.exec(url.pathname);
    if(teams)return send(200,teamDetails(db,Number(teams[1]),teamMode(url.searchParams.get('mode')||teamModes[0]),url.searchParams.get('version')||analysisVersion));
    const match=/^\/api\/snapshots\/(\d+)\/(detail|souls)$/.exec(url.pathname);
    if(match) return send(200,match[2]==='detail'?snapshotDetail(db,Number(match[1]),url.searchParams.get('version') || undefined):inventory(db,Number(match[1]),url.searchParams));
    if(url.pathname.startsWith('/api/'))return send(404,{error:'接口不存在'});
    const path=resolve(dist,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
    if(!path.startsWith(dist+sep))return send(403,{error:'路径无效'});
    const bytes=await readFile(path).catch(()=>null);
    if (!bytes) return send(404,{error:'缺少网页资源，请先构建前端'});
    res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});res.end(bytes);
  } catch(err) { send(400,{error:err instanceof Error?err.message:'请求失败'}); }
});
server.listen(port,'127.0.0.1',()=>{
  console.log(`御魂账号库 http://127.0.0.1:${port}/`);
  recoverTeamWorkers(db);
  scheduleTeams();
});
