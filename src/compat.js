// Sand Maw — original low-cost Canvas2D renderer using the same XZ simulation.
// No textures, WebGL, external assets or audio. Perspective is camera-relative.

import {nameplatePlan,wormName} from './event-feed.js';
import {GRADE} from './color-grade.js';
import {dustPlan} from './dust-emission.js';
import {traceAlpha} from './trail-groove.js';
import {signaturePlan,dustEmitterAllowed} from './quality-degrade.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const TAU=Math.PI*2;
const angleDelta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));

export function createCompat(canvas) {
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx)throw new Error('Canvas2D requires a fresh canvas without a WebGL context.');
  let W=0,H=0,dpr=1,quality='medium',heading=0,ready=false,time=0;
  let px=0,pz=0,c=1,s=0,scale=10,focal=25,anchor=0,horizon=0;
  let sky=null,land=null,lastEvents=null,particles=[],zoom=1;
  const marks=[];
  const grooveMarks=[];const grooveLast=new Map();

  function resize() {
    const rect=canvas.getBoundingClientRect?.();
    const w=Math.max(1,Math.round(canvas.clientWidth||rect?.width||canvas.width||800));
    const h=Math.max(1,Math.round(canvas.clientHeight||rect?.height||canvas.height||500));
    const ratio=Math.min(globalThis.devicePixelRatio||1,quality==='low'?.65:1);
    if(w===W&&h===H&&ratio===dpr)return;
    W=w;H=h;dpr=ratio;
    canvas.width=Math.max(1,Math.round(W*dpr));
    canvas.height=Math.max(1,Math.round(H*dpr));
    ctx.setTransform(dpr,0,0,dpr,0,0);
    horizon=H*.17;
    anchor=H*.53;
    sky=ctx.createLinearGradient(0,0,0,horizon+H*.06);
    sky.addColorStop(0,GRADE.compat.skyTop);sky.addColorStop(.52,GRADE.compat.skyMid);sky.addColorStop(1,GRADE.compat.skyHorizon);
    land=ctx.createLinearGradient(0,horizon,0,H);
    land.addColorStop(0,'#d9a66d');land.addColorStop(.27,'#c89660');land.addColorStop(.60,'#ad794b');land.addColorStop(1,'#815337');
  }
  function setQuality(q) {
    quality=q==='low'?'low':'medium';
    W=0;resize();
  }
  function projected(side,forward,height=0) {
    const denominator=focal+forward;
    if(denominator<focal*.28)return null;
    const k=focal/denominator;
    return {x:W*.5+side*scale*k,y:anchor-forward*scale*.68*k-height*scale*k*.88,k:scale*k,forward};
  }
  function project(x,z,height=0) {
    const dx=x-px,dz=z-pz;
    return projected(-dx*s+dz*c,dx*c+dz*s,height);
  }
  function onscreen(p,margin=12) {
    return p&&p.x>-margin&&p.x<W+margin&&p.y>horizon-95-margin&&p.y<H+margin;
  }
  function oval(x,y,rx,ry,color,rotation=0) {
    if(rx<=0||ry<=0)return;
    ctx.fillStyle=color;
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,rotation,0,TAU);ctx.fill();
  }
  function ring(p,r,color,alpha=1) {
    if(!onscreen(p,r+8))return;
    ctx.globalAlpha=alpha;
    ctx.strokeStyle=color;ctx.lineWidth=Math.max(.9,Math.min(2,r*.12));
    ctx.beginPath();ctx.ellipse(p.x,p.y,r,r*.55,0,0,TAU);ctx.stroke();
    ctx.globalAlpha=1;
  }
  function drawTerrain(worldSize) {
    ctx.fillStyle=sky;ctx.fillRect(0,0,W,horizon+H*.09);
    const sunX=W*(.70+.15*Math.cos(heading*.6)),sunY=horizon*.58;
    oval(sunX,sunY,Math.max(9,H*.043),Math.max(9,H*.043),'#f7d3a6');
    // Distant silhouette layers: cheap broad paths rather than textured pixels.
    const low=quality==='low',phase=heading*.9+px*.012;
    const colors=['#936f52','#b48558','#cd9b67'];
    for(let i=0;i<3;i++) {
      const y=horizon-12+i*7,amp=H*(.021+i*.008);
      ctx.fillStyle=colors[i];ctx.beginPath();ctx.moveTo(0,horizon+H*.1);
      for(let x=0;x<=W+24;x+=Math.max(12,W/(low?24:45))) {
        const t=x/W;
        ctx.lineTo(x,y+amp*Math.sin(t*(5.2+i)+phase+i*1.5)+amp*.45*Math.sin(t*13+i+phase*.7));
      }
      ctx.lineTo(W,horizon+H*.1);ctx.closePath();ctx.fill();
    }
    ctx.fillStyle=land;ctx.fillRect(0,horizon+5,W,H-horizon);
    // Project animated world-space wind ridges; spacing shrinks toward the horizon.
    const step=low?11:5, wave=px*.13+pz*.11;
    const start=Math.floor((-focal*.68+wave)/step)*step;
    ctx.strokeStyle='#f7cf98';ctx.lineWidth=.75;ctx.globalAlpha=.20;
    for(let f=start;f<(low?76:110);f+=step) {
      const forward=f-wave;
      let begun=false;
      ctx.beginPath();
      const samples=low?5:10;
      for(let i=-samples;i<=samples;i++) {
        const side=i*(9+Math.max(0,forward)*.07)*10/samples;
        const ridge=Math.sin(side*.17+f*.22+heading)*1.05+Math.sin(side*.061+f*.081)*2.2;
        const p=projected(side,forward+ridge);
        if(!p)continue;
        if(!begun){ctx.moveTo(p.x,p.y);begun=true;}else ctx.lineTo(p.x,p.y);
      }
      if(begun)ctx.stroke();
    }
    ctx.globalAlpha=1;
    // Sparse stationary grain/stone flecks in world coordinates.
    const grainStep=low?14:8,grainSpan=low?42:64;
    const gx=Math.floor(px/grainStep)*grainStep,gz=Math.floor(pz/grainStep)*grainStep;
    ctx.fillStyle='#6d4e33';ctx.globalAlpha=.26;
    for(let x=gx-grainSpan;x<=gx+grainSpan;x+=grainStep)for(let z=gz-grainSpan;z<=gz+grainSpan;z+=grainStep){
      const hash=Math.sin(x*12.9898+z*78.233)*43758.5453,r=hash-Math.floor(hash);
      const p=project(x+r*6,z+(1-r)*5);
      if(onscreen(p)&&p.y>=horizon+4) {
        const k=clamp(p.k*.045,.4,1.8);
        ctx.fillRect(p.x,p.y,k*2.2,k);
      }
    }
    ctx.globalAlpha=1;
    // A red-brown perimeter thread makes the finite arena legible.
    const b=worldSize*.5;
    if(b-Math.abs(px)<45||b-Math.abs(pz)<45){
      ctx.strokeStyle='#774b37';ctx.lineWidth=2;ctx.globalAlpha=.7;
      const edges=[[-b,-b,b,-b],[b,-b,b,b],[b,b,-b,b],[-b,b,-b,-b]];
      for(const [x1,z1,x2,z2] of edges){
        ctx.beginPath();let started=false;
        const edgeSteps=low?16:40;
        for(let i=0;i<=edgeSteps;i++){
          const t=i/edgeSteps,p=project(x1+(x2-x1)*t,z1+(z2-z1)*t);
          if(!p){started=false;continue;}
          if(!started){ctx.moveTo(p.x,p.y);started=true;}else ctx.lineTo(p.x,p.y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha=1;
    }
  }
  // Groove trail (task 18): compat keeps the signature trench as dark
  // stamped segments with the shared 34s-full / 48s-gone retention curve,
  // thinned to a small ring buffer instead of disappearing.
  function updateGrooves(state){
    const plan=signaturePlan('compat').groove,player=state.player;
    for(const w of state.worms||[]){
      const own=w.id===player.id,dist=Math.hypot(w.x-px,w.z-pz);
      const grounded=w.alive!==false&&!w.airborne&&(w.jumpHeight||0)<.42&&(w.diveDepth||0)<.30*(w.size||1);
      if(!grounded||(!own&&dist>plan.range)){grooveLast.delete(w.id);continue;}
      const prev=grooveLast.get(w.id);
      if(!prev){grooveLast.set(w.id,{x:w.x,z:w.z});continue;}
      const d=Math.hypot(w.x-prev.x,w.z-prev.z),step=own?plan.ownStep:plan.aiStep;
      if(d<step)continue;
      if(d>14){grooveLast.set(w.id,{x:w.x,z:w.z});continue;}
      grooveMarks.push({ax:prev.x,az:prev.z,bx:w.x,bz:w.z,width:(w.size||1)*(w.drifting?1.5:1.1),born:time});
      if(grooveMarks.length>plan.cap)grooveMarks.splice(0,grooveMarks.length-plan.cap);
      grooveLast.set(w.id,{x:w.x,z:w.z});
    }
    ctx.lineCap='round';
    for(let i=grooveMarks.length-1;i>=0;i--){
      const m=grooveMarks[i],alpha=traceAlpha(time-m.born)*plan.opacity;
      if(alpha<=0){grooveMarks.splice(i,1);continue;}
      const a=project(m.ax,m.az),b=project(m.bx,m.bz);
      if(!a||!b||(!onscreen(a,40)&&!onscreen(b,40)))continue;
      const wpx=Math.max(1.2,Math.min(26,b.k*m.width*.9));
      ctx.globalAlpha=alpha*.55;ctx.strokeStyle='#c79a69';ctx.lineWidth=wpx*1.7;
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
      ctx.globalAlpha=alpha;ctx.strokeStyle='#583923';ctx.lineWidth=wpx;
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    }
    ctx.globalAlpha=1;
  }
  function drawFood(food) {
    const low=quality==='low';
    for(const f of food||[]){
      if(low&&(f.x-px)**2+(f.z-pz)**2>53**2)continue;
      const p=project(f.x,f.z);
      if(!onscreen(p,4)||p.y<horizon+2)continue;
      const rich=f.kind==='crystal',remains=f.kind==='remains';
      const r=clamp(p.k*(rich?.19:.11),1.1,7);
      // Glow halo under every orb so strings read on shadow faces too.
      const halo=signaturePlan('compat').glow;
      ctx.globalAlpha=halo.opacity*.55;
      oval(p.x,p.y+r*.35,r*halo.scale*.62,r*halo.scale*.30,'#f5a83e');
      ctx.globalAlpha=1;
      if(rich){
        ctx.fillStyle='#ffdc8d';
        ctx.beginPath();ctx.moveTo(p.x,p.y-r*1.45);ctx.lineTo(p.x+r,p.y);
        ctx.lineTo(p.x,p.y+r*.7);ctx.lineTo(p.x-r,p.y);ctx.closePath();ctx.fill();
      }else{
        oval(p.x,p.y,r,r*.70,remains?'#d9bda3':'#e9b467');
        if(r>2.4&&!low)oval(p.x-r*.19,p.y-r*.15,r*.38,r*.32,'#fff1bd');
      }
    }
  }
  function paintSegment(m) {
    const {p,r,angle,w,own,head,ground}=m,low=quality==='low';
    const sub=m.sub||0;
    if(sub>0&&ground){
      // Render a disturbed sand ridge, never a creature through opaque sand.
      const rr=Math.max(2,m.fullR||r);
      oval(ground.x,ground.y+rr*.10,rr*1.16,rr*.40,'rgba(92,60,35,.30)',angle);
      oval(ground.x,ground.y-rr*.10,rr*1.08,rr*.29,'rgba(232,183,117,.75)',angle);
      if(head){ring(ground,rr*1.47,'#e8b877',.55);ring(ground,rr*1.84,'#d9b17b',.25);}
    }
    if(sub>=.99)return;
    if(!head){
      const tint=w.diving?'#96704c':own?'#d1a773':(w.color||'#aa815c');
      // Dark underside, warm armor plate, thin band: no per-segment gradient.
      if(low){
        // Extend sparse low-quality plates along the worm, so small worms
        // stay legible and connected even with fewer body samples.
        const length=Math.max(r*1.07,Math.min(p.k*(m.stride||2)*.49,r*2.7));
        oval(p.x,p.y,length,r*.62,tint,angle);
      }else{
        oval(p.x,p.y+r*.19,r*1.07,r*.64,'#503624',angle);
        oval(p.x,p.y-r*.06,r*.99,r*.58,tint,angle);
      }
      if(r>4.3&&(!low||(own&&r>6)||(m.near&&r>10))){
        const a=angle+Math.PI/2,cos=Math.cos(a),sin=Math.sin(a);
        ctx.strokeStyle=own?'#e8c28b':'#ddba8c';ctx.lineWidth=Math.max(.7,r*.075);
        ctx.beginPath();ctx.moveTo(p.x+cos*r*.46,p.y+sin*r*.46);
        ctx.quadraticCurveTo(p.x-Math.cos(angle)*r*.33,p.y-Math.sin(angle)*r*.33,p.x-cos*r*.46,p.y-sin*r*.46);
        ctx.stroke();
      }
      return;
    }
    // Head orientation is derived from real simulation heading, not body tangent.
    const forward=project(w.x+Math.cos(w.angle)*w.size*.65,w.z+Math.sin(w.angle)*w.size*.65,(w.jumpHeight||0)-(w.diveDepth||0));
    const a=forward?Math.atan2(forward.y-p.y,forward.x-p.x):angle;
    const dx=Math.cos(a),dy=Math.sin(a),attacking=(w.attackTime||0)>0;
    const opening=attacking?1.22:.88;
    oval(p.x,p.y+r*.14,r*1.08,r*.77,'#4b3023',a);
    oval(p.x-dx*r*.13,p.y-dy*r*.13,r*1.08,r*.72,own?'#e0b984':(w.color||'#b88b62'),a);
    const mx=p.x+dx*r*.45,my=p.y+dy*r*.45;
    // Elliptical mouth, outer armored rim, dark throat, original tooth details.
    oval(mx,my,r*.62*opening,r*.72*opening,'#674127',a);
    oval(mx,my,r*.43*opening,r*.55*opening,'#211810',a);
    if(r>5.5){
      const teeth=own||attacking?8:5;
      ctx.fillStyle='#f1d5ac';
      ctx.beginPath();
      for(let j=0;j<teeth;j++){
        const u=j/teeth*TAU,ux=Math.cos(u),uy=Math.sin(u);
        const tx=dx*ux*r*.48+(-dy)*uy*r*.60,ty=dy*ux*r*.48+dx*uy*r*.60;
        const sideX=-ty*.12,sideY=tx*.12;
        ctx.moveTo(mx+tx+sideX,my+ty+sideY);
        ctx.lineTo(mx+tx*.66,my+ty*.66);
        ctx.lineTo(mx+tx-sideX,my+ty-sideY);
        ctx.closePath();
      }ctx.fill();
    }
    if(own&&sub<.38){
      // Original two-tone rider silhouette, leaning with drift; no asset or extra layer.
      const rx=p.x-dx*r*.72,ry=p.y-dy*r*.72-r*.43;
      const h=clamp(r*.8,7,24),lean=clamp(w.driftAngle||0,-1.25,1.25)*h*.34;
      ctx.fillStyle='#30271f';ctx.beginPath();
      ctx.moveTo(rx-h*.33,ry);ctx.lineTo(rx+lean-h*.22,ry-h*.69);ctx.lineTo(rx+lean+h*.17,ry-h*.69);
      ctx.lineTo(rx+h*.33,ry);ctx.lineTo(rx+h*.07,ry);ctx.lineTo(rx+lean,ry-h*.30);
      ctx.lineTo(rx-h*.07,ry);ctx.closePath();ctx.fill();
      oval(rx+lean,ry-h*.82,h*.16,h*.17,'#32261e');
      if(w.drifting||w.diving||w.airborne){
        ctx.strokeStyle=w.diving?'#b3ded1':w.airborne?'#ffe0a0':'#f6b365';ctx.lineWidth=1.5;
        ctx.beginPath();ctx.moveTo(rx+lean-h*.22,ry-h*.50);ctx.lineTo(rx-h*.52,ry-h*.06);ctx.moveTo(rx+lean+h*.22,ry-h*.50);ctx.lineTo(rx+h*.52,ry-h*.06);ctx.stroke();
      }
    }
    if(own&&ground){
      const rr=Math.max(6,r*1.45),grace=w.invulnerable>0;
      ring(ground,rr,grace?'#94eed5':'#ffe0a0',.85);
    }
  }
  function drawWorms(state) {
    marks.length=0;
    const player=state.player,ratio=state.config?.eatRatio||1.28,low=quality==='low';
    for(const w of state.worms||[]){
      if(w.alive===false)continue;
      const own=w.id===player.id,body=w.body?.length?w.body:[w];
      const distSq=(w.x-px)**2+(w.z-pz)**2;
      // Include body extent when culling: a huge distant worm may still have
      // a tail near the player. The player is never culled.
      if(low&&!own&&distSq>(55+(w.length||13))**2)continue;
      const jump=w.jumpHeight||0;
      const headGround=project(w.x,w.z);
      const danger=!own&&w.mass>=player.mass*ratio;
      const edible=!own&&player.mass>=w.mass*ratio;
      const near=distSq<40**2;
      if(near&&(danger||edible)&&headGround&&(w.diveDepth||0)<w.size*.9){
        ring(headGround,Math.max(5,w.size*headGround.k*1.45),danger?'#f39871':'#fff0ad',.86);
      }
      // Nameplate (task 15): compat 2D gets the same rival read as 3D.
      const plate=!own&&headGround?nameplatePlan({quality,distance:Math.sqrt(distSq),camFacing:1,danger,edible,diveDepth:w.diveDepth||0,size:w.size||1}):null;
      if(plate?.visible){
        const label=wormName(w.id)+' · '+Math.round((w.length||13)*5)+'m';
        ctx.font='bold 10px Arial';ctx.textAlign='center';
        const tw=ctx.measureText(label).width+10;
        ctx.fillStyle=plate.tone==='danger'?'rgba(66,24,12,.82)':'rgba(34,22,15,.72)';
        ctx.fillRect(headGround.x-tw/2,headGround.y-30,tw,14);
        ctx.fillStyle=plate.tone==='danger'?'#ffb59a':'#fff0d4';
        ctx.fillText(label,headGround.x,headGround.y-19);
      }
      // A low-cost shadow path follows the entire projected body.
      if(!low||own||distSq<22**2){
      ctx.strokeStyle=own?'rgba(67,42,24,.46)':'rgba(65,40,27,.28)';
      ctx.lineWidth=Math.max(2,Math.min(13,(headGround?.k||scale)*w.size*.75));
      ctx.lineCap='round';ctx.beginPath();let started=false;
      for(let i=body.length-1;i>=0;i-=(low?2:1)){
        const p=project(body[i].x,body[i].z);
        if(!p){started=false;continue;}
        if(!started){ctx.moveTo(p.x,p.y+2.2);started=true;}else ctx.lineTo(p.x,p.y+2.2);
      }ctx.stroke();
      }
      const stride=low?(own||distSq<26**2?2:3):1;
      for(let i=body.length-1;i>=0;i-=stride){
        const point=body[i],t=i/Math.max(1,body.length-1);
        if(low&&!own&&(point.x-px)**2+(point.z-pz)**2>56**2)continue;
        const airborne=jump*(1-t)**1.35;
        const depth=point.diveDepth||0,sub=clamp(depth/(w.size*(1-.66*t**4)),0,1);
        const ground=project(point.x,point.z),p=project(point.x,point.z,airborne-depth*(1-sub));
        if(!p)continue;
        const fullR=Math.min(125,w.size*p.k*(1-.66*t**4)),r=Math.max(.9,fullR*(1-sub));
        if(!onscreen(p,r+5)||r<.9)continue;
        const q=body[Math.max(0,i-1)],next=project(q.x,q.z,jump*(1-Math.max(0,i-1)/Math.max(1,body.length-1))**1.35);
        const angle=next?Math.atan2(next.y-p.y,next.x-p.x):0;
        if(i!==0)marks.push({p,r,fullR,sub,angle,w,own,head:false,ground,depth:p.forward,stride,near});
      }
      const sub=clamp((w.diveDepth||0)/Math.max(.3,w.size),0,1);
      const p=project(w.x,w.z,jump-(w.diveDepth||0)*(1-sub));
      if(p&&(!low||own||distSq<58**2)&&onscreen(p,w.size*p.k*2)){
        const fullR=Math.min(125,w.size*p.k);marks.push({p,r:Math.max(.9,fullR*(1-sub)),fullR,sub,angle:0,w,own,head:true,ground:headGround,depth:p.forward-.1});
      }
    }
    // Far-to-near painting preserves the depth order when worms cross.
    marks.sort((a,b)=>b.depth-a.depth);
    for(const m of marks)paintSegment(m);
  }
  function emit(x,z,kind,n) {
    const low=quality==='low';
    for(let j=0;j<(low?Math.ceil(n*.55):n)&&particles.length<(low?35:70);j++){
      const a=(j*2.399963+time*5)%TAU;
      const speed=(kind==='jump'?5:2.1)+(j%4)*.5;
      particles.push({x,z,vx:Math.cos(a)*speed,vz:Math.sin(a)*speed,h:kind==='jump'?.7:.1,life:.42+(j%3)*.12,age:0,kind});
    }
  }
  function dust(state,dt){
    if(lastEvents!==state.events){
      lastEvents=state.events;
      for(const e of state.events||[]){
        if(Math.hypot(e.x-px,e.z-pz)>38)continue;
        if(['jump','eat','dive-enter','dive-surface'].includes(e.type))emit(e.x,e.z,e.type,e.type==='jump'?15:7);
      }
    }
    if(Math.floor(time*16)!==Math.floor((time-dt)*16)){
      for(const w of state.worms||[]){
        const dist=Math.hypot(w.x-px,w.z-pz);
        if(w.alive===false||!dustEmitterAllowed('compat',w,{isPlayer:w.id===state.player.id,distance:dist}))continue;
        if((w.jumpHeight||0)>=.25||(w.diveDepth||0)>=(w.size||1)*.9)continue;
        const plan=dustPlan(w,'ultra'),a=w.angle||0,r=w.size||1;
        const ex=w.x-Math.cos(a)*r*plan.rearOffset+Math.cos(a+plan.outerSide*Math.PI/2)*r*.8;
        const ez=w.z-Math.sin(a)*r*plan.rearOffset+Math.sin(a+plan.outerSide*Math.PI/2)*r*.8;
        emit(ex,ez,w.boosting?'boost':'turn',Math.max(2,plan.puffs*2));
      }
    }
    for(let i=particles.length-1;i>=0;i--){
      const d=particles[i];d.age+=dt;
      if(d.age>d.life){particles.splice(i,1);continue;}
      d.x+=d.vx*dt;d.z+=d.vz*dt;
      const p=project(d.x,d.z,d.h+d.age*(d.kind==='jump'?1.5:.25));
      if(!onscreen(p))continue;
      ctx.globalAlpha=.45*(1-d.age/d.life);
      const r=clamp(p.k*(.08+d.age*.22),1,6);
      oval(p.x,p.y,r,r*.64,d.kind==='eat'?'#ffe1a2':'#f5cb97');
    }
    ctx.globalAlpha=1;
  }
  function render(state,dt=1/60){
    if(!state?.player)return;
    resize();dt=Number.isFinite(dt)?clamp(dt,0,.1):1/60;
    time+=dt;
    const player=state.player;
    if(!ready){heading=player.angle||0;zoom=1;ready=true;}
    else heading+=angleDelta(player.angle||0,heading)*(1-Math.exp(-dt*5.8));
    const targetZoom=1/(1+.38*Math.max(0,player.size-1));
    zoom+=(targetZoom-zoom)*(1-Math.exp(-Math.max(dt,1/120)*2.5));
    c=Math.cos(heading);s=Math.sin(heading);px=player.x;pz=player.z;
    // Fit the initial body below the head and reveal more ground as size grows.
    scale=Math.max(4,Math.min(W/45,H/46))*zoom;
    focal=Math.max(19,(anchor-horizon)/(scale*.68));
    drawTerrain(state.worldSize||192);
    updateGrooves(state);
    drawFood(state.food);
    drawWorms(state);
    dust(state,dt);
  }
  function reset(){ready=false;heading=0;time=0;zoom=1;particles=[];lastEvents=null;grooveMarks.length=0;grooveLast.clear();}
  function dispose(){reset();ctx.clearRect(0,0,canvas.width,canvas.height);}
  resize();
  return {render,resize,reset,dispose,setQuality,cameraHeading:()=>heading};
}
