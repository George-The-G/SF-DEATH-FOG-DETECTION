/* Lets the learned controller practise on real slides beside the made-up ones. It is given the angle the rider's board had and scored on
   the angle it reaches, the speed at the end and staying over the board. Weight and grip vary from try to try, so that it can't learn one rider by heart.
   Reads <rider>_<road>.json, wind.json and exam.json (left out) from a folder in the git-ignored data/calibration/. Written densely: an experiment.
   node spikes/calibration/real_slides.mjs train <folder> <rider> <state.json> <seconds> [road to leave out]   (goes on from state.json)
   node spikes/calibration/real_slides.mjs judge <folder> <rider> <state.json|game|plain> [exam] */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SIZE, createPolicy } from '../controller/policy.mjs';
import { makeSlide, ride, judge, rng } from '../controller/practice.mjs';
import { loadRuns, slidesOf, mach1Gear } from '../../tools/calibration/riders.mjs';
import { evalRollout } from '../../tools/calibration/loss.mjs';
import { makeTrackingPilot } from '../../tools/calibration/fit_run.mjs';
const GAME=new URL('../controller/weights.json',import.meta.url),[MODE,C,RIDER,...ARGS]=isMainThread?process.argv.slice(2):workerData.args;
const ALL=readdirSync(C).filter(f=>f.startsWith(RIDER+'_')&&f.endsWith('.json')).map(f=>f.slice(RIDER.length+1,-5));
const exam=JSON.parse(readFileSync(C+'/exam.json')).runs,wind=JSON.parse(readFileSync(C+'/wind.json')).runs,{spec,grip}=mach1Gear();spec.wheels.urethane=grip;
function slides(road,ex=false){const {course,runs}=loadRuns(`${C}/${RIDER}_${road}.json`),out=[];for(const r of runs){if(exam.includes(r.id)!==ex)continue;
 for(const z of slidesOf(r.samples)){const S=r.samples,m=Math.max(...S.slice(z.i0,z.i1).map(p=>Math.abs(p.slipMiss)));if(m>12||S[z.i1].t-S[z.i0].t<.5)continue;
  const sd=Math.sign(S[(z.i0+z.i1)>>1].slipDeg)||1,run={...r,samples:S.map(p=>({...p,slipDeg:Math.max(-85,Math.min(85,p.slipDeg))}))};out.push({road,course,run,t0:S[z.i0].t,sd,w:wind[r.id]})}}return out}
function real(q,W,full,vary){const o=vary?{mass:65+35*vary(),grip:.92+.16*vary(),lead:1.2+.6*vary()}:{mass:90.7,grip:1,lead:1.5},hw=vary?structuredClone(spec):spec;if(vary){hw.wheels.urethane={...grip,muPeak:grip.muPeak*o.grip,muSlideBase:grip.muSlideBase*o.grip}}const p0=makeTrackingPilot(q.course,q.run),act=W?createPolicy(W,'angle'):null,w={side:0,angle:0,since:0,kick:0,left:0};let tip=0,ticks=0;
 const {trace}=evalRollout(q.course,q.run,(t,sim,ref)=>{if(t>q.t0-.4){ticks++;if(Math.max(Math.abs(sim.bio.s.tipLat),Math.abs(sim.bio.s.tipLon))>1&&sim.s.speed>4)tip++}const i=p0(t,sim,ref),sd=Math.sign(i.slideTarget||0);if(sd!==w.side){w.side=sd;w.since=0}else w.since++;w.angle=Math.abs(i.slideTarget||0);return act?act(i,w,sim.bio.s,sim.s):i},
  {hardware:hw,riderOpts:{mass:o.mass,tuckCdA:.33,standCdA:.98,gloveMaxFrac:.24,gloveMu:.18},envOpts:{windX:q.w.windX,windZ:q.w.windZ,rhoAir:q.w.rhoAir,airC:q.w.tempC},tStart:Math.max(0,q.t0-o.lead),tScoreStart:q.t0-.4,tEnd:q.t0+2.2,recordTrace:true});
 let e=0;for(const p of trace)e+=Math.min(4,((p.slipSim-p.slipReal)/18)**2);e/=trace.length;const a=trace[0],b=trace.at(-1),dv=(b.spdSim-a.spdSim)-(b.spdReal-a.spdReal);
 const cost=e+Math.min(4,(dv/6)**2)+3*tip/Math.max(1,ticks);if(!full)return cost;
 const sh=(k)=>{const g=trace.map(p=>q.sd*p[k]),pk=Math.max(...g),i=g.indexOf(pk),o=g.findIndex(x=>x>Math.min(30,.6*pk)),h=g.findIndex((x,j)=>j>i&&x<10);return[trace[Math.max(0,o)].t-q.t0,pk,(h<0?trace.at(-1).t:trace[h].t)-q.t0]};
 return{cost,dv,tip:tip>12,r:sh('slipReal'),s:sh('slipSim')}}
const noise=(seed)=>{const r=rng(seed),n=new Float64Array(SIZE);for(let i=0;i<SIZE;i++)n[i]=Math.sqrt(-2*Math.log(r()+1e-12))*Math.cos(2*Math.PI*r());return n};
const med=a=>[...a].sort((x,y)=>x-y)[a.length>>1],rms=a=>Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length);
if(!isMainThread){const T=workerData.roads.flatMap(r=>slides(r)); T.sort((a,b)=>(a.t0*7919%1)-(b.t0*7919%1));parentPort.on('message',({p,seeds,pick,made})=>{parentPort.postMessage(seeds.map(sd=>{const e=noise(sd);return[sd,...[1,-1].map(g=>{const w=p.map((x,i)=>x+g*.05*e[i]);let c=0;for(const k of pick)c+=real(T[k%T.length],w,false,rng(sd*31+k))/pick.length;let m=0;for(const q of made)m+=ride(makeSlide(q),w).cost/made.length;return[c,m]})]}))})}
else if(MODE==='judge'){const f=ARGS[0],W=f==='plain'?null:JSON.parse(readFileSync(f==='game'?GAME:f)).weights;
 for(const road of ALL){const R=slides(road,ARGS[1]==='exam').map(q=>real(q,W,true));const c=(k,i)=>med(R.map(r=>r[k][i])).toFixed(2);
  console.log(f,road,'n',R.length,'cost',R.length&&(R.reduce((s,r)=>s+r.cost,0)/R.length).toFixed(2),'speed at end off',rms(R.map(r=>r.dv)).toFixed(1),'bias',med(R.map(r=>r.dv)).toFixed(1),'| out at real',c('r',0),'sim',c('s',0),'| peak',c('r',1),c('s',1),'| back',c('r',2),c('s',2),'| fell',R.filter(r=>r.tip).length)}
 if(W&&!ARGS[1]){const P=W;for(const[n,o]of[['one',q=>!q.linked.length],['linked',q=>q.linked.length>0]])console.log('  practice',n,JSON.stringify(judge(P,5e6,120,o,{thumb:'angle'})))}}
else{const [f,secs,skip]=ARGS,base=Float64Array.from(JSON.parse(readFileSync('spikes/controller/weights.json')).weights),roads=ALL.filter(r=>!r.startsWith(skip||'?')),st=existsSync(f)?JSON.parse(readFileSync(f)):{weights:JSON.parse(readFileSync('spikes/controller/weights.json')).weights,m:0,v:0,g:0};
 let p=Float64Array.from(st.weights),m=st.m?Float64Array.from(st.m):new Float64Array(SIZE),v=st.v?Float64Array.from(st.v):new Float64Array(SIZE),g=st.g;const t0=Date.now(),pool=Array.from({length:4},()=>new Worker(fileURLToPath(import.meta.url),{workerData:{roads,args:process.argv.slice(2)}}));
 const ask=(w,msg)=>new Promise(ok=>{w.once('message',ok);w.postMessage(msg)});let log=[];
 while(Date.now()-t0<secs*1000){g++;const pick=Array.from({length:12},(_,i)=>g*12+i),made=Array.from({length:12},(_,i)=>3e6+g*12+i),seeds=Array.from({length:24},(_,i)=>9e6+g*100+i);
  const res=(await Promise.all(pool.map((w,c)=>ask(w,{p,pick,made,seeds:seeds.filter((_,i)=>i%4===c)})))).flat(),grad=new Float64Array(SIZE);
  for(const part of[0,1]){const all=res.flatMap(r=>[r[1][part],r[2][part]]).sort((a,b)=>a-b),rk=c=>all.indexOf(c)/(all.length-1)-.5;for(const r of res){const e=noise(r[0]),k=rk(r[1][part])-rk(r[2][part]);for(let i=0;i<SIZE;i++)grad[i]+=k*e[i]*.5}}
  log.push([0,1].map(k=>res.reduce((s,r)=>s+r[1][k]+r[2][k],0)/res.length/2));
  for(let i=0;i<SIZE;i++){const q=grad[i]/24/.05*.1+.02*(p[i]-(base[i]??0));m[i]=.9*m[i]+.1*q;v[i]=.99*v[i]+.01*q*q;p[i]-=0.008*(m[i]/(1-.9**g))/(Math.sqrt(v[i]/(1-.99**g))+1e-8)}}
 pool.forEach(w=>w.terminate());writeFileSync(f,JSON.stringify({weights:[...p],m:[...m],v:[...v],g}));const mean=(a,k)=>(a.reduce((s,x)=>s+x[k],0)/a.length).toFixed(2),h=log.length>>1;console.log('rounds',g,'real cost',mean(log.slice(0,h),0),'>',mean(log.slice(h),0),'made-up',mean(log.slice(0,h),1),'>',mean(log.slice(h),1))}
