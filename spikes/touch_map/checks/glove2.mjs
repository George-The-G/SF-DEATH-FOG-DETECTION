// how often does a glove-down swipe work? by swipe time, thumb height at the swipe, path, board, speed. a success: slides >=25 deg, hand on road within .5 s for most of the hold, not lost, not past 95
import {N,newThumb,W,RR as R,sd,reseed} from './lib.mjs';
export function ride(board,o){const b=N(W(o.g),'skater');b.setPreset(board);b.s.skill=o.sk;b.s.strength=o.str;const st=b.s.stance=o.st;b.place(0,0,0,o.v);const th=newThumb();th.follow=!process.env.OLD;th.stance=st;th.size(390,844,590,1);const X=195,t0=600,rel=t0+o.ms+1000;th.down(1,X,o.y0,0);
let r={mx:0,held:0,hn:0,hand:0,low:0,lost:0,past:0,warn:0,air:0,at:0},l=0;
for(let k=1;k<200;k++){const T=k*16.667;let x,y;if(T<t0){const q=Math.min(1,T/(o.setms||350));x=X+(o.pre||0)*q*-o.d;y=o.y0+(o.y1-o.y0)*q}else{const z=Math.min(1,(T-t0)/o.ms),zz=Math.min(1,Math.max(0,(T-rel)/150));x=X-o.d*(o.pre||0)*(1-z)+o.d*o.amp*z*(1-zz);y=o.y1+(o.y2-o.y1)*z}
th.move(1,x,y,T);th.feel(b.s.air>0,b.s.on);const i=th.read(T);b.step({steer:i.steer,thr:i.thr,btn:i.btn,intent:th.intent(T,b.s.speed)},{});const a=Math.abs(b.sim.s.slide)*57.3,bi=b.sim.bio.s;if(b.s.air>0)r.air=1;
if(T>t0&&T<rel){r.mx=Math.max(r.mx,a);if(a>25&&!r.at)r.at=T-t0;if(T>t0+400){r.hn++;r.held+=a;if(bi.gloveLoad>30)r.hand++;}if(a>95)r.past=1;if((b.s.wobble||0)>.4)r.warn=1}
if(T>t0&&b.s.speed>4.5&&Math.max(Math.abs(bi.tipLat),Math.abs(bi.tipLon))>1){if(++l>12)r.lost=1}else l=0}
r.held/=r.hn;r.hand/=r.hn;r.slid=r.mx>25;r.ok=r.slid&&r.hand>.5&&!r.lost&&!r.past&&!r.air;return r}
export function many(n,f,seed=5){reseed(seed);const c={n:0,slid:0,hand:0,lost:0,past:0,warn:0,air:0,ok:0,held:0,short:0};for(let q=0;q<n;q++){const o={g:R(.03,.12),sk:.55,str:1,st:sd(),d:sd(),v:R(6,18),y0:700,y1:640,amp:R(90,130),ms:R(60,130)};const board=f(o)||'ryan_zm1',r=ride(board,{...o,y2:o.y2??o.y1});c.n++;c.slid+=r.slid;c.hand+=r.slid&&r.hand>.5;c.lost+=r.lost;c.past+=r.past;c.warn+=r.warn;c.air+=r.air;c.ok+=r.ok;c.held+=r.slid?r.held:0;c.short+=r.slid&&r.held<15}return c}
const show=(t,c)=>console.log(t.padEnd(44),['ok','slid','hand','lost','past','warn','air','short'].map(k=>k+' '+(100*c[k]/c.n).toFixed(0).padStart(3)).join('  '),' held',(c.held/c.slid).toFixed(0));
if(process.argv[1].endsWith('glove2.mjs')){const n=160;
for(const ms of [60,90,120,150,180,220,280])show('swipe '+ms+' ms, thumb 60px up first',many(n,o=>{o.ms=ms}));
for(const ms of [120,180,240])show('  same, pre-carve 40px, '+ms+' ms',many(n,o=>{o.ms=ms;o.pre=40}));
for(const y of [700,680,660,640,620,605])show('at height '+(700-y)+'px up, 90 ms',many(n,o=>{o.ms=90;o.y1=y;}));
for(const up of [30,60,90])for(const ms of [90,130,180])show('diagonal: rises '+up+'px in the swipe, '+ms+' ms',many(n,o=>{o.ms=ms;o.y1=700;o.y2=700-up}));
for(const up of [30,60])for(const ms of [90,130])show('low, swipe comes down '+up+'px, '+ms+' ms',many(n,o=>{o.ms=ms;o.y1=620;o.y2=620+up}));
for(const b of ['ryan_zm1','freeride','cruiser'])for(const v of [6,10,14,18])show(b+' '+v+' m/s, 60px up, 90 ms',many(n,o=>{o.v=v;o.ms=90;return b}));
for(const ms of [90,150])show('STANDING: 70px back, '+ms,many(n,o=>{o.ms=ms;o.y1=770}));}
