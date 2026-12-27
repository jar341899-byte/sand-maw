// Rider-only approximation of diffuse sky/sand bounce. World-space, matte,
// textured and bounded; never changes exposure, direct shadows or terrain.
import {CINEMA_SUN} from './cinematic-lighting.js';
const k=Math.hypot(CINEMA_SUN.x,CINEMA_SUN.y,CINEMA_SUN.z);
const sun=[CINEMA_SUN.x/k,CINEMA_SUN.y/k,CINEMA_SUN.z/k];
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
// Keep the procedural approximation testable independently of the WebGL context.
export function riderBounceIrradiance(normal,strength=1){
  const n=Math.hypot(...normal);if(!n)return [0,0,0];
  const v=normal.map(x=>x/n),shade=1-smooth(-.25,.65,v.reduce((sum,x,i)=>sum+x*sun[i],0));
  const sky=clamp(.5+.5*v[1]),w=clamp(strength)*(.10+.34*shade);
  return [.82,.58,.37].map((x,i)=>w*mix(x,[.57,.67,.76][i],sky));
}
const patched=new WeakSet();
export function installRiderReadability(root,strength=1){
  strength=clamp(strength);if(!strength)return 0;
  let count=0;
  function hook(material){
    if(!material?.isMeshStandardMaterial||patched.has(material))return;
    patched.add(material);count++;
    const compile=material.onBeforeCompile,previousKey=material.customProgramCacheKey.call(material);
    const uniform={value:strength};
    material.onBeforeCompile=function(shader,renderer){
      compile.call(this,shader,renderer);
      shader.uniforms.uRiderBounceStrength=uniform;
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float uRiderBounceStrength;')
        .replace('#include <lights_fragment_end>',`// Small extra hemispherical irradiance on the rider only.
          // No camera-powered fill light; normal orientation controls bounce.
          vec3 riderBounceN=inverseTransformDirection(geometryNormal,viewMatrix);
          const vec3 riderSun=vec3(${sun.map(x=>x.toFixed(7)).join(',')});
          float riderShade=1.0-smoothstep(-.25,.65,dot(riderBounceN,riderSun));
          float riderSky=clamp(.5+.5*riderBounceN.y,0.,1.);
          vec3 riderAir=mix(vec3(.82,.58,.37),vec3(.57,.67,.76),riderSky);
          irradiance+=riderAir*uRiderBounceStrength*(.10+.34*riderShade);
          // A small low-frequency environment radiance helps matte iron hooks
          // on the dark side; use Three's existing roughness/metallic BRDF.
          // Dielectric cloth gets almost no extra specular contribution.
          vec3 riderReflect=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix);
          vec3 riderEnv=mix(vec3(.52,.38,.23),vec3(.67,.73,.80),clamp(.5+.5*riderReflect.y,0.,1.));
          radiance+=riderEnv*uRiderBounceStrength*material.metalness*(.065+.045*riderShade);
          #include <lights_fragment_end>`);
    };
    material.customProgramCacheKey=()=>previousKey+'|rider-bounce-sm004-v1';
    material.needsUpdate=true;
  }
  root?.traverse(o=>{if(o.isMesh){if(Array.isArray(o.material))o.material.forEach(hook);else hook(o.material);}});
  return count;
}
