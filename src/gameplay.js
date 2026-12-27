import {terrainHeight, terrainSlope} from './terrain.js';
import {stepHeading, limitBend, cutoffEligible, headSweptHitsBody} from './steering.js';
import {SPICE, chainPoint} from './spice-glow.js';
// Sand Maw: deterministic, rendering-independent arena simulation.
// Positions and headings are in XZ world coordinates. All durations are seconds.
export const GAME_CONFIG = Object.freeze({
  fixedStep: 1 / 60,
  maxFrameTime: 0.25,
  worldSize: 192,
  aiCount: 18,
  foodCount: 280,
  baseMass: 20,
  baseSpeed: 20,
  turnRate: 2.65,
  driftResponse: 4.1,
  boostResponse: 3.15,
  jumpResponse: 1.9,
  boostFactor: 1.7,
  jumpFactor: 1.82,
  playerGrace: 22,
  aiPlayerHuntDelay: 35,
  maxEnergy: 100,
  boostDrain: 24,
  energyRegen: 16,
  diveDrain: 12,
  diveInDuration: 0.64,
  diveOutDuration: 0.48,
  diveDepthRadiusFactor: 2.0,
  diveDepthRiderClearance: 2.8,
  jumpCost: 18,
  jumpDuration: 0.82,
  jumpCooldown: 1.15,
  attackDuration: 0.62,
  eatRatio: 1.28,
  naturalEatRatio: 1.8,
  aiGrowth: 0.58,
  aiMassCap: 190,
  winMass: 320
});

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const mix = (a, b, t) => a + (b - a) * t;
const angleDiff = (to, from) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const distanceSq = (ax, az, bx, bz) => (ax - bx) ** 2 + (az - bz) ** 2;
const COLORS = ['#b58a62','#bd9c78','#d0ad7a','#856c58','#a18162','#bd8260','#e1ba87','#95795e','#c69e70'];

function random(s) {
  // Mulberry32, stored on the state so replay depends only on seed and inputs.
  let t = s.rng = (s.rng + 0x6D2B79F5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function rand(s, min, max) { return mix(min, max, random(s)); }

function dimensions(w) {
  const r = Math.max(0.1, w.mass / GAME_CONFIG.baseMass);
  w.size = clamp(r ** 0.34, 0.52, 5.1);
  w.length = clamp(13 * r ** 0.47, 6.5, 61);
}
function updateBody(w, initialize = false, dt = 0) {
  const count = clamp(Math.ceil(w.length / 0.94) + 1, 12, 68);
  const spacing = w.length / (count - 1);
  if (initialize) w.body.length = 0;
  w.body[0] ||= {x:w.x,z:w.z,diveDepth:0};
  w.body[0].x = w.x; w.body[0].z = w.z;
  // Append a point behind the current tail rather than stretching from the head.
  while (w.body.length < count) {
    const last = w.body[w.body.length - 1];
    const previous = w.body[w.body.length - 2];
    const a = previous ? Math.atan2(last.z - previous.z,last.x - previous.x) : w.angle + Math.PI;
    w.body.push({x:last.x + Math.cos(a)*spacing,z:last.z + Math.sin(a)*spacing,diveDepth:last.diveDepth||0});
  }
  w.body.length = count;
  // Advect vertical depth down the moving worm rather than teleporting every
  // segment under the sand. Depth follows the same world-distance chain as XZ.
  const depthFlow=clamp(Math.max(w.speed||0,4)*dt/Math.max(.01,spacing),0,1);
  for(let i=count-1;i>0;i--){
    w.body[i].diveDepth=initialize?0:mix(w.body[i].diveDepth||0,w.body[i-1].diveDepth||0,depthFlow);
    if(w.body[i].diveDepth<.001)w.body[i].diveDepth=0;
  }
  w.body[0].diveDepth=w.diveDepth||0;
  // A chain of distance constraints preserves inertia and avoids body gaps.
  // Each segment also bends at most MAX_SEGMENT_BEND from its neighbour, so
  // a sharp head turn ripples down the chain as an S instead of folding.
  for (let i = 1; i < w.body.length; i++) {
    const p = w.body[i-1], q = w.body[i];
    const dx = q.x-p.x, dz = q.z-p.z, d = Math.hypot(dx,dz);
    let dir = d < 1e-8 ? w.angle + Math.PI : Math.atan2(dz,dx);
    if (i > 1) {
      const prev = w.body[i-2];
      dir = limitBend(Math.atan2(p.z-prev.z,p.x-prev.x), dir);
    }
    q.x = p.x + Math.cos(dir)*spacing; q.z = p.z + Math.sin(dir)*spacing;
  }
}

function makeWorm(state, id, x, z, angle, mass, ai, color) {
  const w = {
    id,x,z,angle,mass,color,ai,alive:true,speed:GAME_CONFIG.baseSpeed,
    size:1,length:13,body:[],groundY:terrainHeight(x,z),terrainSlope:0,airborne:false,coastHeight:0,verticalSpeed:0,coastCooldown:0,driftAngle:0,tailSlip:0,diving:false,drifting:false,energy:100,boosting:false,burrowing:true,jumpHeight:0,
    diveDepth:0,diveProgress:0,diveState:"surface",diveLocked:false,
    jumpProgress:0,attackTime:0,jumpTime:0,jumpCooldown:0,jumpHeld:false,
    vx:Math.cos(angle)*GAME_CONFIG.baseSpeed,vz:Math.sin(angle)*GAME_CONFIG.baseSpeed,headingRate:0,
    prevX:x,prevZ:z,decisionTime:0,aiAngle:angle,aiBoost:false,aiJump:false,
    invulnerable:ai ? 1 : state.config.playerGrace,respawnTime:0
  };
  dimensions(w); updateBody(w,true); return w;
}
function safePosition(state, avoidPlayer = true, minDistance = 30) {
  const bound = state.worldSize/2 - 18;
  for (let i = 0; i < 80; i++) {
    const x = rand(state,-bound,bound), z = rand(state,-bound,bound);
    if (avoidPlayer && state.player && distanceSq(x,z,state.player.x,state.player.z) < minDistance**2) continue;
    if (state.worms.some(w => w.alive && w.body.some(p=>distanceSq(x,z,p.x,p.z)<7**2))) continue;
    return {x,z};
  }
  const a = rand(state,0,TAU);
  return {x:Math.cos(a)*bound,z:Math.sin(a)*bound};
}
function spawnAI(state, id, index, initial = false) {
  // Some smaller worms are natural early prey; larger rivals start far away.
  const giant=index%7===0;
  const p=safePosition(state,true,initial?(giant?48:20):35);
  const mass = giant ? rand(state,38,62) : index % 3===0 ? rand(state,21,37) : rand(state,8,19);
  return makeWorm(state,id,p.x,p.z,rand(state,0,TAU),mass,true,COLORS[index % COLORS.length]);
}
function addFood(state,x,z,value,kind='spice') {
  const bound=state.worldSize/2-2;
  state.food.push({id:state.nextFoodId++,x:clamp(x,-bound,bound),z:clamp(z,-bound,bound),value,kind});
}
function spawnFood(state) {
  const bound=state.worldSize/2-3, rich=random(state)<SPICE.richShare;
  if(state.foodClusters.length&&random(state)<SPICE.chainShare){
    // Orbs string along each cluster's arc chain (spice-glow.js), so a
    // feeding run reads as following a glowing string, not a disc blob.
    const center=state.foodClusters[Math.floor(random(state)*state.foodClusters.length)];
    const p=chainPoint(center,center.angle,random(state),rand(state,-1,1),rand(state,-1,1));
    addFood(state,p.x,p.z,rich?5:2,rich?'crystal':'spice');
  }else addFood(state,rand(state,-bound,bound),rand(state,-bound,bound),rich?5:2,rich?'crystal':'spice');
}

export function createGame(options = {}) {
  const config = {...GAME_CONFIG,...options};
  if(!Number.isFinite(config.fixedStep)||config.fixedStep<=0) config.fixedStep=GAME_CONFIG.fixedStep;
  if(!Number.isFinite(config.maxFrameTime)||config.maxFrameTime<=0) config.maxFrameTime=GAME_CONFIG.maxFrameTime;
  const seed = Number.isFinite(options.seed) ? options.seed>>>0 : 14261226;
  const worldSize = Number.isFinite(config.worldSize) ? Math.max(80,config.worldSize) : GAME_CONFIG.worldSize;
  const state = {config,seed,rng:seed,worldSize,player:null,worms:[],food:[],status:'ready',score:0,elapsed:0,events:[],nextFoodId:1,accumulator:0};
  const clusterRng={rng:seed^0x6f4d23a1};
  state.foodClusters=Array.from({length:SPICE.clusterCount},(_,i)=>{
    const a=i*TAU/SPICE.clusterCount+rand(clusterRng,-.20,.20),r=worldSize*(i%2===0?.35:.23)*rand(clusterRng,.9,1.1);
    return {x:Math.cos(a)*r,z:Math.sin(a)*r,angle:rand(clusterRng,0,TAU)};
  });
  state.player=makeWorm(state,'player',0,0,0,config.baseMass,false,'#d8b57d');
  state.worms.push(state.player);
  const aiCount = clamp(Math.trunc(config.aiCount),0,60);
  for(let i=0;i<aiCount;i++) state.worms.push(spawnAI(state,'ai-'+(i+1),i,true));
  for(let i=0;i<clamp(Math.trunc(config.foodCount),0,1500);i++) {
    // Reliable early food, then resources across the full arena.
    if(i<Math.min(28,config.foodCount)) {
      const a=rand(state,0,TAU),r=rand(state,5,24);
      addFood(state,Math.cos(a)*r,Math.sin(a)*r,2,'spice');
    } else spawnFood(state);
  }
  return state;
}
export const resetGame = createGame;

function event(state,type,w,value=0,targetId) {
  state.events.push({type,x:w.x,z:w.z,id:w.id,value,...(targetId===undefined?{}:{targetId})});
}
function gain(state,w,amount,kind,targetId,pos) {
  if(w.ai) amount=Math.min(amount*state.config.aiGrowth,Math.max(0,state.config.aiMassCap-w.mass));
  w.mass += amount; dimensions(w);
  if(!w.ai) state.score += Math.round(amount * (kind==='worm'?15:10));
  event(state,'eat',w,amount,targetId);
  const e = state.events[state.events.length-1]; e.kind=kind;
  // Pickup feedback bursts at the orb, not at the worm's head.
  if(pos){e.x=pos.x;e.z=pos.z;}
}
function aiInput(state,w,dt) {
  w.decisionTime -= dt;
  // Cached decisions at 4-6 Hz; steering physics remains at 60 Hz.
  if(w.decisionTime<=0) {
    w.decisionTime=rand(state,0.15,0.29);
    let threat=null,prey=null,threatD=Infinity,preyD=Infinity;
    for (const other of state.worms) {
      if(other===w || !other.alive) continue;
      const d=distanceSq(w.x,w.z,other.x,other.z);
      if(other.mass>=w.mass*state.config.eatRatio && d < (23+other.size*2)**2 && d<threatD) {threat=other;threatD=d;}
      if(w.mass>=other.mass*state.config.eatRatio && other.invulnerable<=0 && (other.ai||state.elapsed>=state.config.aiPlayerHuntDelay) && d<(other.ai?28+w.size*3:12+w.size*2.3)**2 && d<preyD) {prey=other;preyD=d;}
    }
    if(threat) {
      w.aiAngle=Math.atan2(w.z-threat.z,w.x-threat.x)+rand(state,-0.21,0.21);
      w.aiBoost=w.energy>35;
      w.aiJump=false;
    } else if (prey) {
      const d=Math.sqrt(preyD);
      // Lead a moving prey slightly; predictable but not a perfect pursuit bot.
      const lead=clamp(d/Math.max(w.speed,1)*0.35,0,0.7);
      w.aiAngle=Math.atan2(prey.z+prey.vz*lead-w.z,prey.x+prey.vx*lead-w.x);
      w.aiBoost=d<(prey.ai?20:11) && w.energy>45;
      w.aiJump=d < (8+w.size*2) && w.energy>state.config.jumpCost+20 && Math.abs(angleDiff(w.aiAngle,w.angle))<0.72;
    } else {
      let nearest=null,dMin=34**2;
      for(const f of state.food) {
        const d=distanceSq(w.x,w.z,f.x,f.z);
        if(d<dMin){nearest=f;dMin=d;}
      }
      w.aiAngle=nearest?Math.atan2(nearest.z-w.z,nearest.x-w.x):w.aiAngle+rand(state,-0.8,0.8);
      w.aiBoost=false; w.aiJump=false;
    }
    const bound=state.worldSize/2-12;
    if(Math.abs(w.x)>bound || Math.abs(w.z)>bound) {
      // Replace away-facing choices before reaching the arena edge.
      const tx=clamp(w.x,-bound+9,bound-9)-w.x,tz=clamp(w.z,-bound+9,bound-9)-w.z;
      if(Math.cos(w.aiAngle)*tx+Math.sin(w.aiAngle)*tz<0.15) {
        w.aiAngle=Math.atan2(tz,tx);
        w.aiBoost=false;w.aiJump=false;
      }
    }
  }
  return {x:Math.cos(w.aiAngle),z:Math.sin(w.aiAngle),boost:w.aiBoost,jump:w.aiJump};
}

function move(state,w,input,dt) {
  const c=state.config;
  w.prevX=w.x;w.prevZ=w.z;
  w.invulnerable=Math.max(0,w.invulnerable-dt);
  w.jumpCooldown=Math.max(0,w.jumpCooldown-dt);
  if(w.jumpTime>0) w.jumpTime=Math.max(0,w.jumpTime-dt);
  w.attackTime=Math.max(0,w.attackTime-dt);
  // Hold to submerge, release to emerge. Energy exhaustion is release-latched
  // so a held button never cycles repeatedly between brief dives and recovery.
  if(!input.dive)w.diveLocked=false;
  const wasDiveState=w.diveState||'surface';
  const diveHeld=Boolean(input.dive)&&!w.diveLocked&&w.energy>0.1&&w.jumpTime<=0&&w.coastHeight<=0.01;
  w.diving=diveHeld;
  if(w.diving){
    w.energy=Math.max(0,w.energy-c.diveDrain*dt);
    if(w.energy<=0.1){w.diving=false;w.diveLocked=true;}
  }
  const progress=clamp(w.diveProgress||0,0,1);
  w.diveProgress=clamp(progress+(w.diving?dt/c.diveInDuration:-dt/c.diveOutDuration),0,1);
  if(w.diveProgress>0.999999)w.diveProgress=1;
  if(w.diveProgress<0.000001)w.diveProgress=0;
  const eased=w.diveProgress*w.diveProgress*(3-2*w.diveProgress);
  w.diveDepth=(w.size*c.diveDepthRadiusFactor+c.diveDepthRiderClearance)*eased;
  w.diveState=w.diving?(w.diveProgress===1?'submerged':'entering'):(w.diveProgress>0?'emerging':'surface');
  if(w.diveState!==wasDiveState){
    if(w.diveState==='entering')event(state,'dive-enter',w,w.diveDepth);
    else if(w.diveState==='submerged')event(state,'dive-deep',w,w.diveDepth);
    else if(w.diveState==='emerging')event(state,'dive-surface',w,w.diveDepth);
    else event(state,'dive-exit',w,w.diveDepth);
  }
  const underground=w.diving||w.diveDepth>.03;
  if(underground)w.attackTime=0;
  const jump=Boolean(input.jump);
  if(jump && !underground && (!w.jumpHeld || w.ai) && w.jumpTime<=0 && w.jumpCooldown<=0 && w.energy>=c.jumpCost) {
    w.energy-=c.jumpCost;w.jumpTime=c.jumpDuration;w.jumpCooldown=c.jumpCooldown;w.attackTime=c.attackDuration;
    event(state,'jump',w);
  }
  w.jumpHeld=jump;
  if(w.jumpTime>0) {
    w.jumpProgress=clamp(1-w.jumpTime/c.jumpDuration,0,1);
    w.jumpHeight=Math.sin(Math.PI*w.jumpProgress)*(2.2+w.size*0.75);
    w.burrowing=false;
  } else {
    w.jumpProgress=0;w.jumpHeight=0;w.burrowing=true;
  }
  const wasBoosting=w.boosting;
  if(!input.boost || w.energy>20) w.boostLocked=false;
  w.boosting=Boolean(input.boost) && !underground && !w.boostLocked && w.energy>0.1 && w.jumpTime<=0;
  if(w.boosting) {
    w.energy=Math.max(0,w.energy-c.boostDrain*dt);
    if(w.energy<=0.01) w.boosting=false;
  } else if(w.jumpTime<=0&&!w.diving) w.energy=Math.min(c.maxEnergy,w.energy+c.energyRegen*dt);
  if(w.boosting && !wasBoosting) event(state,'boost',w);
  // A short lockout at empty energy prevents stuttering boosts when held.
  if(w.energy<0.5 && input.boost) w.boostLocked=true;
  if(w.boostLocked) w.boosting=false;
  const ix=Number.isFinite(input.x)?input.x:0,iz=Number.isFinite(input.z)?input.z:0;
  w.drifting=Boolean(input.drift)&&!underground&&w.jumpTime<=0;
  const steer=Number.isFinite(input.steer)?clamp(input.steer,-1,1):0;
  const target=(ix*ix+iz*iz>1e-6)?Math.atan2(iz,ix):w.angle;
  const inertia=1+0.36*Math.max(0,w.size-1);
  const turning=c.turnRate/inertia*(underground?.84:w.drifting?1.24:w.boosting?.83:w.jumpTime>0?.52:1);
  w.prevAngle=w.angle;
  // Angular inertia: heading rate winds up/down instead of snapping to the
  // turn-rate cap. Bigger worms also wind up slower (same inertia divisor).
  const diff=angleDiff(target,w.angle);
  // Relative steering (incl. steer=0 with no direction) unwinds through
  // inertia; direction steering caps the step so it cannot overshoot.
  const steerMode=Math.abs(steer)>0.02||(Number.isFinite(input.steer)&&ix*ix+iz*iz<=1e-6);
  const desiredRate=steerMode?steer*turning:clamp(diff/Math.max(dt,1e-6),-turning,turning);
  const stepped=stepHeading(w.angle,w.headingRate||0,desiredRate,dt,steerMode?Infinity:Math.abs(diff),1/inertia);
  w.angle=stepped.angle;w.headingRate=stepped.headingRate;
  const previousGround=w.groundY;
  const previousSlope=w.terrainSlope;
  const oldDir=Math.hypot(w.vx,w.vz)>0.001?Math.atan2(w.vz,w.vx):w.angle;
  const slip=Math.abs(angleDiff(w.angle,oldDir));
  const driftGrip=1.55+1.35*Math.max(0,(slip-.60)/.65)**2;
  const grip=(underground?6.8:w.drifting?driftGrip:w.jumpTime>0||w.coastHeight>0.01?c.jumpResponse:w.boosting?c.boostResponse:c.driftResponse)/inertia;
  const vAngle=oldDir+angleDiff(w.angle,oldDir)*(1-Math.exp(-dt*grip));
  const slope=terrainSlope(w.x,w.z);
  const incline=slope.x*Math.cos(vAngle)+slope.z*Math.sin(vAngle);
  const base=c.baseSpeed*clamp(1.08-0.08*w.size,0.68,1.07)*(w.ai?.84:1);
  // Maintain longitudinal momentum through a turn; steer direction is independent.
  const slideFactor=w.drifting?1.07:1;
  const gradeFactor=clamp(1-incline*.52,.76,1.23);
  const desired=base*gradeFactor*slideFactor*(w.jumpTime>0?c.jumpFactor:w.boosting?c.boostFactor:underground?.70:1);
  const speed=mix(Math.hypot(w.vx,w.vz),desired,1-Math.exp(-dt*(w.boosting?4.8:3.5)/inertia));
  w.vx=Math.cos(vAngle)*speed;w.vz=Math.sin(vAngle)*speed;
  w.x+=w.vx*dt;w.z+=w.vz*dt;
  const bound=state.worldSize/2-w.size;
  let hit=false;
  if(w.x>bound || w.x<-bound){w.x=clamp(w.x,-bound,bound);if(w.vx*Math.sign(w.x)>0)w.vx=-w.vx*.55;hit=true;}
  if(w.z>bound || w.z<-bound){w.z=clamp(w.z,-bound,bound);if(w.vz*Math.sign(w.z)>0)w.vz=-w.vz*.55;hit=true;}
  if(hit){w.angle=Math.atan2(w.vz,w.vx);w.headingRate=0;}
  w.speed=Math.hypot(w.vx,w.vz);
  w.driftAngle=angleDiff(Math.atan2(w.vz,w.vx),w.angle);
  w.groundY=terrainHeight(w.x,w.z);
  const nextSlope=terrainSlope(w.x,w.z);
  w.terrainSlope=(nextSlope.x*w.vx+nextSlope.z*w.vz)/Math.max(.001,w.speed);
  w.coastCooldown=Math.max(0,w.coastCooldown-dt);
  if(w.jumpTime>0||underground||hit){w.coastHeight=0;w.verticalSpeed=0;}
  else if(w.coastHeight>0.01){
    const worldY=previousGround+w.coastHeight+w.verticalSpeed*dt-12*dt*dt;
    w.verticalSpeed-=24*dt;
    w.coastHeight=Math.max(0,worldY-w.groundY);
    if(w.coastHeight<=.01){w.coastHeight=0;w.verticalSpeed=0;w.coastCooldown=.75;event(state,'land',w);}
  }else if(w.coastCooldown<=0&&w.speed>c.baseSpeed*1.18&&previousSlope>.12&&w.terrainSlope<previousSlope-.008){
    // An ascending slope begins to fall away under speed. Carry vertical
    // momentum into an independent ballistic arc rather than a button jump.
    w.verticalSpeed=clamp(previousSlope*w.speed+2.8,3.5,12);
    w.coastHeight=.035;w.attackTime=c.attackDuration;
    event(state,'takeoff',w);
  }
  if(w.coastHeight>.01){w.jumpHeight=w.coastHeight;w.burrowing=false;}
  w.airborne=w.jumpTime>0||w.coastHeight>.01;
  if(underground){w.burrowing=true;w.jumpHeight=0;}
  updateBody(w,false,dt);
  const tail=w.body[w.body.length-1],tailAhead=w.body[w.body.length-2];
  w.tailSlip=angleDiff(Math.atan2(tailAhead.z-tail.z,tailAhead.x-tail.x),w.angle);
}
function pointSegmentDistSq(px,pz,ax,az,bx,bz) {
  const dx=bx-ax,dz=bz-az,k=dx*dx+dz*dz;
  const t=k<1e-10?0:clamp(((px-ax)*dx+(pz-az)*dz)/k,0,1);
  return distanceSq(px,pz,ax+t*dx,az+t*dz);
}
function collisionWithMouth(attacker,prey,headOnly=false) {
  const offset=attacker.size*0.85;
  const mx=attacker.x+Math.cos(attacker.angle)*offset,mz=attacker.z+Math.sin(attacker.angle)*offset;
  const px=attacker.prevX+Math.cos(attacker.angle)*offset,pz=attacker.prevZ+Math.sin(attacker.angle)*offset;
  // Test the swept forward mouth against every body segment: no frame tunnelling.
  const radius=attacker.size*1.15+prey.size*0.67;
  for(let i=0;i<(headOnly?1:prey.body.length);i++) {
    const p=prey.body[i];
    if((p.diveDepth||0)>prey.size*1.1)continue;
    if(pointSegmentDistSq(p.x,p.z,px,pz,mx,mz)<=radius*radius) return true;
    if(i===0&&pointSegmentDistSq(0,0,px-prey.prevX,pz-prey.prevZ,mx-prey.x,mz-prey.z)<=radius*radius)return true;
  }
  return false;
}
function kill(state,prey,attacker,cause='mouth') {
  prey.alive=false;prey.respawnTime=3.2;prey.boosting=false;prey.burrowing=false;
  const harvested=prey.mass*0.66;
  gain(state,attacker,harvested,'worm',prey.id);
  event(state,'death',prey,0,attacker.id);
  // Tag the cause so the feed can tell a cut-off from an ordinary bite.
  state.events[state.events.length-1].cause=cause;
  // Remains make the contested kill site interesting to nearby survivors.
  for(let i=0;i<Math.min(8,Math.ceil(prey.mass/14));i++) {
    const p=prey.body[Math.min(prey.body.length-1,i*2)];
    addFood(state,p.x+rand(state,-0.6,0.6),p.z+rand(state,-0.6,0.6),2,'remains');
  }
  if(!prey.ai) state.status='dead';
}
function resolvePredation(state) {
  // Stable, largest-first resolution prevents order-dependent double consumption.
  const attackers=state.worms.filter(w=>w.alive).sort((a,b)=>b.mass-a.mass);
  for(const a of attackers) {
    if(!a.alive) continue;
    for(const b of state.worms) {
      const active=a.attackTime>0;
      const ratio=active?state.config.eatRatio:state.config.naturalEatRatio;
      if(a===b||!a.alive||!b.alive||a.diving||b.diving||a.diveDepth>a.size*.22||b.diveDepth>b.size*.22||b.invulnerable>0||a.mass<b.mass*state.config.eatRatio) continue;
      // Early learning phase: even incidentally crossing an AI is harmless.
      if(!b.ai && state.elapsed<state.config.aiPlayerHuntDelay && !active) continue;
      // A broad phase includes trailing body length.
      if(distanceSq(a.x,a.z,b.x,b.z)>(b.length+a.size*4+5)**2) continue;
      const mouthKill=a.mass>=b.mass*ratio&&collisionWithMouth(a,b,!active);
      // Cut-off: turning hard across the prey's path so its head runs into
      // the flank. The early learning phase stays harmless for the player.
      const cutoffKill=!mouthKill&&cutoffEligible(a,b,state.config.eatRatio)
        &&(b.ai||state.elapsed>=state.config.aiPlayerHuntDelay)
        &&headSweptHitsBody(b.prevX,b.prevZ,b.x,b.z,a.body,a.size*.9+b.size*.67,undefined,a.size*1.1);
      if(mouthKill||cutoffKill) {
        kill(state,b,a,cutoffKill?'cutoff':'mouth');
        if(state.status==='dead')return;
      }
    }
  }
}
function resolveFood(state) {
  for(let i=state.food.length-1;i>=0;i--) {
    const f=state.food[i];
    for(const w of state.worms) {
      if(!w.alive||w.diving||w.diveDepth>w.size*.22)continue;
      const reach=w.size*0.95+0.63;
      if(pointSegmentDistSq(f.x,f.z,w.prevX,w.prevZ,w.x,w.z)<=reach*reach) {
        state.food.splice(i,1);
        gain(state,w,f.value,f.kind,f.id,f);
        break;
      }
    }
  }
}
function tick(state,input,dt) {
  state.elapsed+=dt;
  for(let i=0;i<state.worms.length;i++) {
    const w=state.worms[i];
    if(!w.alive) {
      if(w.ai) {
        w.respawnTime-=dt;
        if(w.respawnTime<=0)state.worms[i]=spawnAI(state,w.id,i-1);
      }
      continue;
    }
    move(state,w,w.ai?aiInput(state,w,dt):input,dt);
  }
  resolvePredation(state);
  if(state.status==='dead')return;
  resolveFood(state);
  const target=clamp(Math.trunc(state.config.foodCount),0,1500);
  for(let n=0;state.food.length<target && n<3;n++) spawnFood(state);
  if(state.player.mass>=state.config.winMass && state.worms.every(w=>!w.alive||w===state.player||w.mass<=state.player.mass))state.status='won';
}

export function updateGame(state,input={},dt=0) {
  // Event buffer covers the entire caller frame, including all fixed substeps.
  state.events.length=0;
  if(state.status!=='playing')return state;
  if(!Number.isFinite(dt)||dt<=0)return state;
  const step=state.config.fixedStep;
  state.accumulator+=Math.min(dt,state.config.maxFrameTime);
  // Preserve an input edge that arrives on a render frame shorter than a step.
  if(input.jump)state.pendingJump=true;
  while(state.accumulator+1e-10>=step && state.status==='playing') {
    tick(state,{...input,jump:Boolean(input.jump||state.pendingJump)},step);
    state.pendingJump=false;
    state.accumulator=Math.max(0,state.accumulator-step);
  }
  return state;
}
