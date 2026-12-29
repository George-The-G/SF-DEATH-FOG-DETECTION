import {run} from './f.mjs';const mix=(a,b,q)=>a+(b-a)*Math.min(1,Math.max(0,q));const med=a=>a.sort((x,y)=>x-y)[a.length>>1]??NaN;
let out='';for(const [nm,y] of [['stand',775],['low',640]]){out+=nm+' ';
const go=(X,until=3400)=>{const r=[];for(const v of [8,12,16])for(const st of [1,-1])for(const board of ['ryan_zm1','freeride'])r.push(run({v,st,d:1,board,until,path:T=>[T<500?0:T<1100?mix(0,90,(T-500)/100):X(T-1100),mix(700,y,T/350)]}));return r};
const L=r=>r.reduce((s,q)=>s+q.at(-1)[4],0);
for(const [a,m] of [[30,150],[45,150],[75,150],[75,300],[75,600],[75,1000]]){const r=go(T=>mix(90,90+a,T/m));out+=`${a}/${m}:${r.filter(q=>q.some(z=>z[5]&&z[0]>1100)).length}${L(r)?'L'+L(r):''} `}
for(const b of [25,45,60]){const r=go(T=>mix(90,90-b,T/250));out+=`| back${b}:${med(r.map(q=>q[119][1])).toFixed(0)} `}
const r=go(T=>70+20*Math.cos(T/900*2*Math.PI));out+=`| pend ${med(r.map(q=>Math.min(...q.slice(80,140).map(z=>z[1])))).toFixed(0)}..${med(r.map(q=>Math.max(...q.slice(80,140).map(z=>z[1])))).toFixed(0)}\n     `}
console.log(process.env.PX,process.env.BK,process.env.SN,process.env.MO,out);
