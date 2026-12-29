// George's corner: straight, then a bend; a simple steersman holds his place on the road with `turn` and lean. node corner.mjs <dir> [radius] [v0] [grade] [n] [trace]
const [,,D,RA='45',V='16',GR='0.08',NN='36',TR]=process.argv;const {N,newThumb,RR:R,reseed}=await import('/mnt/project-files/game/reviews/tools/lib.mjs');
const G=57.3,rad=+RA,g=+GR,L0=+(process.env.L0||32),ang=(process.env.ANG||90)/G;
// road: along +x for L0, then bends (side: +1 right) through ang, then straight. s = distance along it, e = offset to the right
const road=(x,z,side)=>{const zz=z*side;if(x<L0)return{s:x,e:zz*1,dir:0};const cx=L0,cz=rad,dx=x-cx,dz=zz-cz;let a=Math.atan2(dx,-dz);if(a<0)a+=2*Math.PI;if(a<=ang&&a>=0)return{s:L0+a*rad,e:rad-Math.hypot(dx,dz)>0?rad-Math.hypot(dx,dz):rad-Math.hypot(dx,dz),dir:a};const ex=cx+rad*Math.sin(ang),ez=cz-rad*Math.cos(ang),c=Math.cos(ang),s=Math.sin(ang),px=x-ex,pz=zz-ez;return{s:L0+ang*rad+px*c+pz*s,e:-px*s+pz*c,dir:ang}};
const world=(side)=>({minute:0,surface(x,z,a,b,o){const h=(X,Z)=>-g*road(X,Z,side).s,y=h(x,z),nx=-(h(x+.2,z)-h(x-.2,z))/.4,nz=-(h(x,z+.2)-h(x,z-.2))/.4,l=Math.hypot(nx,1,nz);o.y=y;o.nx=nx/l;o.ny=1/l;o.nz=nz/l;o.wet=0;o.onRoad=true;o.edge=0;o.node=0;return o},collide(x,z,r,o){o.x=x;o.z=z;o.nx=o.nz=o.hits=0;o.wedged=false;return o},nearestRoad:(x,z)=>({x,z:0,tx:1,tz:0,edge:0})});
const {newThumb:NT}=await import('./lib.mjs');const SPEED=+(process.env.PXS||700),LATE=+(process.env.LATE||9); // px/s the thumb moves at most, ticks he sees late
reseed(7);let ok=0,lost=0,stop=0,n=0;const wide=[],vEnd=[],hands=[];
for(let q=0;q<+NN;q++){const side=q%2?1:-1,st=q%4<2?1:-1,b=N(world(side),'skater');b.setPreset(['ryan_zm1','freeride','cruiser'][(q/4|0)%3]);b.s.skill=R(.3,1);b.s.strength=R(.8,1.2);b.s.stance=st;b.place(0,0,0,+V);const d=-side,th=NT();th.follow=true;th.stance=st;th.size(390,844,590,1);const Y=+(process.env.Y||655);let px=0,ph=0,run=0,L=0,worst=0,hd=0,ht=0,tEnd=0,start=0,goal=0,v=SPEED;const seen=[];th.down(1,195,700,0);
for(let k=1;k<60*14;k++){const T=k*16.667,r=b.sim.bio.s,s=b.sim.s,p=road(b.s.x,b.s.z,side),a=((s.fakie?180:0)+s.slide*G*d);seen.push([p,s.h*side-p.dir,a,b.s.speed]);const [P,herr,A,sp]=seen[Math.max(0,seen.length-1-LATE)],left=L0+ang*rad-P.s;v=SPEED;
if(ph===0){goal=0;if(L0-P.s<+(process.env.AT||16)){ph=1;start=T}}
if(ph===1){goal=T-start<350?92:182;v=T-start<150?1000:SPEED;if(A>160)ph=2}
if(ph===2){const need=sp*sp/rad/9.81,c=Math.max(.15,Math.min(.85,need+0.05*-P.e-1.2*herr));goal=182-40*(c-.15)/.75;v=300;if(left<+(process.env.OUT||8))ph=3}
if(ph===3){goal=0;if(a<40&&!tEnd)tEnd=T;if(tEnd&&T-tEnd>800){ph=4;break}}
px+=Math.max(-v/60,Math.min(v/60,goal-px));th.move(1,195+d*px,700+(Y-700)*Math.min(1,T/300),T);th.feel(b.s.air>0,b.s.on,s.round||0);const i=th.read(T);b.step({steer:i.steer,thr:i.thr,btn:i.btn,intent:th.intent(T,b.s.speed)},{});
run=b.s.speed>3&&Math.max(Math.abs(r.tipLat),Math.abs(r.tipLon))>1?run+1:0;if(run>12)L=1;if(b.s.speed<1.5){stop++;break}
if(ph>=1&&ph<4)worst=Math.max(worst,Math.abs(p.e));if(ph===2){ht++;hd+=r.gloveLoad>5}
if(TR&&+TR===q&&k%6===0)console.log(String(T|0).padStart(5),'ph',ph,'s',p.s.toFixed(0),'e',p.e.toFixed(1),'herr',(herr*G).toFixed(0),'ang',a.toFixed(0),'px',px.toFixed(0),'v',b.s.speed.toFixed(1),'hand',r.gloveLoad.toFixed(0))}
n++;ok+=ph===4&&Math.abs(b.sim.s.slide)<.35&&!L&&!b.sim.s.fakie;lost+=L;wide.push(worst);vEnd.push(b.s.speed);hands.push(ht?hd/ht:0)}
const m=(a,f)=>{a.sort((x,y)=>x-y);return a[Math.min(a.length-1,a.length*f|0)]};if(!TR)console.log('radius',rad,'v',V,'y',process.env.Y||655,'in, backwards, out regular',ok,'/',n,'lost',lost,'stopped',stop,'off his line m',m(wide,.5).toFixed(1),m(wide,.9).toFixed(1),'speed at the end',m(vEnd,.5).toFixed(1),'hand down',(100*m(hands,.5)).toFixed(0)+'%')
