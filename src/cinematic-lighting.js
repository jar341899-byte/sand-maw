import * as THREE from 'three';
import {GRADE} from './color-grade.js';

// V6 film lighting. This is the SAME world-space sun for sky, terrain
// occlusion and conventional dynamic shadow maps.
export const CINEMA_SUN = Object.freeze({x:-40,y:13,z:-18});
export const CINEMA_FOG = GRADE.film.fog; // warm haze, see color-grade.js
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

function duneHeight(height,world,x,z){
  const outside=Math.max(0,Math.hypot(x,z)-world*.78);
  const distant=clamp(outside/58,0,1)*(
    2.5*Math.sin(x*.034+Math.sin(z*.021)*2.8)+1.7*Math.cos(z*.041-x*.019)
  );
  return height(x,z)+distant;
}

/**
 * Directional height-field visibility: for every ground point, compute the
 * maximum height of the terrain along rays toward the sun, projected back
 * onto the point. This is world-space, not a painted shadow or screen filter.
 * A moving object is exposed to sun iff its actual height clears the horizon.
 * Two bytes encode absolute blocker height; hardware interpolation is linear
 * on their weighted sum. One lookup per material pixel independent of arena
 * polygon count. Valid for this static terrain and fixed sun direction.
 */
export function bakeDuneHorizon(height,world=192,n=384){
  const extent=world+230,cell=extent/n,half=extent/2;
  const grid=new Float32Array(n*n);
  for(let iz=0;iz<n;iz++)for(let ix=0;ix<n;ix++)
    grid[iz*n+ix]=duneHeight(height,world,(ix+.5)*cell-half,(iz+.5)*cell-half);
  const sunHorizontal=Math.hypot(CINEMA_SUN.x,CINEMA_SUN.z);
  const dx=CINEMA_SUN.x/sunHorizontal,dz=CINEMA_SUN.z/sunHorizontal,slope=CINEMA_SUN.y/sunHorizontal;
  const rays=[];
  // Dense near samples retain the crest shape. Farther occluders have
  // diminishing importance at a 15-degree sun angle.
  for(let t=cell*1.4;t<68;t+=Math.max(cell, t*.075))
    rays.push({dx:t*dx/cell,dz:t*dz/cell,drop:t*slope});
  function at(px,pz){
    const x=Math.floor(px),z=Math.floor(pz),fx=px-x,fz=pz-z,k=z*n+x;
    if(x<0||z<0||x>=n-1||z>=n-1)return -100;
    return (grid[k]*(1-fx)+grid[k+1]*fx)*(1-fz)+(grid[k+n]*(1-fx)+grid[k+n+1]*fx)*fz;
  }
  const bytes=new Uint8Array(n*n*4);
  let shade=0,sunlit=0,heroHeightClear=0,maxRise=-Infinity;
  for(let iz=0;iz<n;iz++)for(let ix=0;ix<n;ix++){
    let blocker=-16;
    for(const ray of rays)blocker=Math.max(blocker,at(ix+ray.dx,iz+ray.dz)-ray.drop);
    const i=iz*n+ix,k=i*4;
    const v=Math.round(clamp((blocker+16)/32,0,1)*65535);
    bytes[k]=v>>8;bytes[k+1]=v&255;bytes[k+2]=0;bytes[k+3]=255;
    if(Math.abs((ix+.5)*cell-half)<world/2&&Math.abs((iz+.5)*cell-half)<world/2){
      const rise=blocker-grid[i];maxRise=Math.max(maxRise,rise);
      if(rise>.30){shade++;if(rise<1.5)heroHeightClear++;}
      else sunlit++;
    }
  }
  return {bytes,n,extent,metrics:{gridSize:n,raySamples:rays.length,shadowedGroundFraction:shade/Math.max(1,shade+sunlit),maxBlockerRise:maxRise,shadowedButClearAtRiderHeightFraction:heroHeightClear/Math.max(1,shade)}};
}

export function createCinematicLighting(height){
  let texture=null,worldSize=0,horizonMetrics=null;
  const uniformTexture={value:null},uniformExtent={value:422},uniformEnabled={value:1};
  const hooked=new WeakSet();
  const shaderData=`
    uniform sampler2D tCineHorizon;
    uniform float uCineExtent,uCineEnabled;
    varying vec3 vCineWorld;
    float cineSunVisibility(){
      vec2 uv=vCineWorld.xz/uCineExtent+.5;
      vec2 border=smoothstep(vec2(0.),vec2(.018),uv)*smoothstep(vec2(0.),vec2(.018),1.-uv);
      vec2 q=texture2D(tCineHorizon,clamp(uv,0.,1.)).rg;
      float horizon=(q.r*65280.+q.g*255.)/65535.*32.-16.;
      // Penumbra includes height-field sampling error and an enlarged dusty sun
      // disk. Bias is in meters, not a darkening multiplier on the indirect light.
      float visibility=smoothstep(-.24,.18,vCineWorld.y-horizon+.13);
      return mix(1.,mix(.10,1.,visibility),uCineEnabled*border.x*border.y);
    }
  `;
  function prepare(world=192){
    if(texture&&worldSize===world){uniformEnabled.value=1;return;}
    texture?.dispose();
    const start=performance.now(),data=bakeDuneHorizon(height,world);
    texture=new THREE.DataTexture(data.bytes,data.n,data.n,THREE.RGBAFormat,THREE.UnsignedByteType);
    texture.colorSpace=THREE.NoColorSpace;texture.minFilter=texture.magFilter=THREE.LinearFilter;
    texture.wrapS=texture.wrapT=THREE.ClampToEdgeWrapping;texture.generateMipmaps=false;texture.needsUpdate=true;
    uniformTexture.value=texture;uniformExtent.value=data.extent;uniformEnabled.value=1;worldSize=world;
    horizonMetrics={...data.metrics,bakeMs:Math.round(performance.now()-start)};
  }
  function attachMaterial(material){
    if(!material?.isMeshStandardMaterial||hooked.has(material))return;
    hooked.add(material);
    const compile=material.onBeforeCompile,cacheKey=material.customProgramCacheKey;
    // Bind previous cache key before wrapping; default Three key uses
    // onBeforeCompile.toString() and would otherwise erase material identity.
    const cache=cacheKey.call(material);
    material.onBeforeCompile=function(shader,renderer){
      compile.call(this,shader,renderer);
      shader.uniforms.tCineHorizon=uniformTexture;shader.uniforms.uCineExtent=uniformExtent;shader.uniforms.uCineEnabled=uniformEnabled;
      shader.vertexShader=shader.vertexShader
        .replace('#include <common>','#include <common>\nvarying vec3 vCineWorld;')
        .replace('#include <project_vertex>',`
          vec4 cineWorld=vec4(transformed,1.);
          #ifdef USE_BATCHING
            cineWorld=batchingMatrix*cineWorld;
          #endif
          #ifdef USE_INSTANCING
            cineWorld=instanceMatrix*cineWorld;
          #endif
          vCineWorld=(modelMatrix*cineWorld).xyz;
          #include <project_vertex>`);
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <common>','#include <common>\n'+shaderData)
        .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
          float cineVisibility=cineSunVisibility();
          reflectedLight.directDiffuse*=cineVisibility;
          reflectedLight.directSpecular*=cineVisibility;`);
    };
    material.customProgramCacheKey=()=>cache+'|cinematic-horizon-v6';
    material.needsUpdate=true;
  }
  function attach(root){
    root?.traverse(o=>{
      if(!o.isMesh)return;
      if(Array.isArray(o.material))o.material.forEach(attachMaterial);
      else attachMaterial(o.material);
    });
  }
  function disable(){uniformEnabled.value=0;}
  function dispose(){texture?.dispose();texture=null;uniformTexture.value=null;worldSize=0;}
  function metrics(){return horizonMetrics;}
  return {prepare,attach,attachMaterial,disable,dispose,metrics};
}

// Stable world-space shadow texel centers avoid the moving sun-map jitter.
// The projection orientation stays fixed relative to the actual sky sun.
export function centerSunShadow(sun,x,y,z){
  const d=new THREE.Vector3(CINEMA_SUN.x,CINEMA_SUN.y,CINEMA_SUN.z).normalize();
  const right=new THREE.Vector3(0,1,0).cross(d).normalize();
  const up=d.clone().cross(right).normalize();
  const p=new THREE.Vector3(x,y,z),camera=sun.shadow.camera;
  const texel=(camera.right-camera.left)/sun.shadow.mapSize.x;
  const rx=p.dot(right),uy=p.dot(up);
  p.addScaledVector(right,Math.round(rx/texel)*texel-rx);
  p.addScaledVector(up,Math.round(uy/texel)*texel-uy);
  sun.target.position.copy(p);
  sun.position.copy(p).add(new THREE.Vector3(CINEMA_SUN.x,CINEMA_SUN.y,CINEMA_SUN.z));
  sun.target.updateMatrixWorld();
}
