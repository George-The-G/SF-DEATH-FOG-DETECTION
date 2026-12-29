export const D=process.argv[2];const R='file://'+D+'/site/v3/game/';
export const {createBody:N}=await import(R+'skater/player2.js');export const {newThumb}=await import(R+'ui/hand.js');export const {BTN}=await import(R+'core/const.js');
export const W=(g)=>{const ny=1/Math.sqrt(1+g*g);return{minute:0,surface(x,z,a,b,o){o.y=x*-g;o.nx=g*ny;o.ny=ny;o.nz=0;o.wet=0;o.onRoad=true;o.edge=0;o.node=0;return o},collide(x,z,r,o){o.x=x;o.z=z;o.nx=o.nz=o.hits=0;o.wedged=false;return o},nearestRoad:(x,z)=>({x,z:0,tx:1,tz:0,edge:0})}};
let seed=11;export const reseed=s=>{seed=s};export const rnd=()=>(seed=seed*16807%2147483647)/2147483647,RR=(a,b)=>a+(b-a)*rnd(),sd=()=>rnd()<.5?1:-1;
