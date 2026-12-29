// after swipes of every length, from several starting places and on several phones: a held swipe stays a check, a push to the edge goes round, home brings him back
import {ride} from './pend.mjs';
const {THUMB}=await import('file://'+process.argv[2]+'/site/v3/game/ui/thumb.js');if(process.env.SET)Object.assign(THUMB,JSON.parse(process.env.SET));const jobs=[];for(const w of [360,390,430])for(const off of [0,40])for(const X of [90,120,140])jobs.push([w,off,X]);
for(const [w,off,X] of jobs){const mid=w/2+off,edge=w-6-mid;if(X>edge-8)continue;const e=100+(X-80)*.5,o=[];
for(const [n,path] of [['held',[[e,X],[4600,X]]],['to the edge',[[e,X],[600,X],[950,edge],[1900,edge],[2300,40],[2500,0],[4600,0]]],['ease back, edge',[[e,X],[600,X],[800,X-35],[1150,X-35],[1500,edge],[2300,edge],[2700,40],[2900,0],[4600,0]]],['sweep',[[250,edge],[1500,edge],[1900,40],[2200,0],[4600,0]]]]){
const R=[];for(const v of [11,15])for(const st of [1,-1])for(const y of [660,780])for(const d of off?[1]:[1,-1])for(const board of ['ryan_zm1','freeride'])R.push(ride({v,st,y,d,board,mid,w,path,until:4600}));
const pk=R.map(r=>Math.max(...r.map(z=>z.round||0))*57.3).sort((a,b)=>a-b);o.push(`${n}: over ${R.filter(r=>r.some(z=>z.round>1.66)).length}/${R.length} peak ${pk[0].toFixed(0)}..${pk[pk.length>>1].toFixed(0)}..${pk.at(-1).toFixed(0)} end regular ${R.filter(r=>Math.abs(r.at(-1).a)<90).length} lost ${R.reduce((s,r)=>s+r.at(-1).lost,0)}`)}
console.log(`phone ${w} from ${mid} swipe ${X} |`,o.join(' | '))}
