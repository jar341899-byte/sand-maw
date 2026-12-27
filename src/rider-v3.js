// Original procedural desert traveler. No external character mesh, texture, or recording.
// Local coordinates: +X forward, Y up, +Z rider right. Soles at Y=0, hood at ~1.22.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {armPose} from './rider-pose.js';
const TAU=Math.PI*2, Y=new THREE.Vector3(0,1,0);
const V=(x,y,z)=>new THREE.Vector3(x,y,z);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t;
function seeded(seed){return ()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};}
function sampleProfile(a,t){const k=t*(a.length-1),i=Math.min(a.length-2,Math.floor(k)),f=k-i;return [mix(a[i][0],a[i+1][0],f),mix(a[i][1],a[i+1][1],f)];}
function texturePack(kind,N=512){
  const rand=seeded(kind==='cloth'?82741:38193),height=new Float32Array(N*N);
  const rgba=new Uint8Array(N*N*4),normal=new Uint8Array(N*N*4),rough=new Uint8Array(N*N*4);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const u=x/N,v=y/N;
    const cross=Math.sin(u*TAU*83+.18*Math.sin(v*TAU*7))*Math.sin(v*TAU*91+.23*Math.sin(u*TAU*9));
    const patch=Math.sin(u*TAU*4+1.3*Math.cos(v*TAU*3))*Math.sin(v*TAU*5+1.7*Math.sin(u*TAU*2));
    const grain=rand()-.5,stipple=Math.sin(u*TAU*71+v*TAU*39)*Math.sin(v*TAU*63-u*TAU*52);
    const h=kind==='cloth'?.14*cross+.10*patch+.025*grain:.12*patch+.085*stipple+.045*grain;
    const i=y*N+x,k=i*4; height[i]=h;
    const shade=clamp(kind==='cloth'?.84+.08*patch+.055*cross+.034*grain:.83+.10*patch+.05*stipple+.04*grain,.56,1);
    rgba[k]=Math.round(shade*255);rgba[k+1]=Math.round(shade*254);rgba[k+2]=Math.round(shade*249);rgba[k+3]=255;
    const r=Math.round(clamp((kind==='cloth'?.9:.77)+.04*patch+.02*grain,.6,1)*255);
    rough[k]=rough[k+1]=rough[k+2]=r;rough[k+3]=255;
  }
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const ix=(y*N+x)*4,dx=(height[y*N+(x+1)%N]-height[y*N+(x+N-1)%N]),dy=(height[((y+1)%N)*N+x]-height[((y+N-1)%N)*N+x]);
    const inv=1/Math.sqrt(1+dx*dx+dy*dy);normal[ix]=Math.round((-dx*inv*.5+.5)*255);normal[ix+1]=Math.round((-dy*inv*.5+.5)*255);normal[ix+2]=Math.round((inv*.5+.5)*255);normal[ix+3]=255;
  }
  function tex(bytes,space){const t=new THREE.DataTexture(bytes,N,N,THREE.RGBAFormat);t.colorSpace=space;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.repeat.set(kind==='cloth'?2:1.35,kind==='cloth'?2.5:1.45);t.needsUpdate=true;return t;}
  return {map:tex(rgba,THREE.SRGBColorSpace),normalMap:tex(normal,THREE.NoColorSpace),roughnessMap:tex(rough,THREE.NoColorSpace)};
}
// Continuous loft along a curved anatomical silhouette. Profile radii are elliptical;
// actual folds are displaced geometry, not disconnected spherical/cylindrical limbs.
function sweep(points,profile,{segments=48,sides=28,fold=.08,frequency=8,phase=0,taperEnds=false}={}){
  const curve=new THREE.CatmullRomCurve3(points.map(p=>V(...p)),false,'centripetal');
  const frames=curve.computeFrenetFrames(segments,false),pts=[],uv=[],index=[];
  for(let i=0;i<=segments;i++){
    const t=i/segments,c=curve.getPointAt(t),[rA,rB]=sampleProfile(profile,t),n=frames.normals[i],b=frames.binormals[i];
    const wrinkleEnvelope=.40+.60*Math.sin(Math.PI*t);
    for(let j=0;j<=sides;j++){
      const a=j/sides*TAU;
      const wrinkle=Math.sin(t*TAU*frequency+.66*Math.sin(a*3+t*5)+phase)*fold*wrinkleEnvelope;
      const fold2=Math.sin(t*TAU*(frequency*1.83)+Math.sin(a*6+phase))*fold*.44;
      const longitudinal=.022*Math.cos(a*5+Math.sin(t*8+phase)*.75)+.012*Math.sin(a*11+t*19);
      const cap=taperEnds?Math.max(.03,Math.min(1,t*16,(1-t)*16)):1;
      const s=(1+wrinkle+fold2+longitudinal)*cap;
      const p=c.clone().addScaledVector(n,Math.cos(a)*rA*s).addScaledVector(b,Math.sin(a)*rB*s);
      pts.push(p.x,p.y,p.z);uv.push(j/sides,t);
    }
  }
  for(let i=0;i<segments;i++)for(let j=0;j<sides;j++){const a=i*(sides+1)+j,b=a+1,c=a+sides+1,d=c+1;index.push(a,b,c,b,d,c);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(index);g.computeVertexNormals();return g;
}
function torsoLoft(){
  const sections=[
    [.43,-.022,.115,.164],[.46,-.021,.138,.18],[.51,-.015,.145,.186],[.57,-.004,.151,.178],
    [.61,.006,.163,.192],[.67,.017,.170,.207],[.73,.029,.176,.226],[.79,.040,.179,.237],
    [.84,.052,.166,.247],[.89,.074,.144,.214],[.935,.084,.094,.105]];
  const pts=[],uv=[],idx=[],R=60,S=52;
  for(let i=0;i<=R;i++){
    const t=i/R,k=t*(sections.length-1),j=Math.min(sections.length-2,Math.floor(k)),f=k-j;
    const [y,cx,rx,rz]=sections[j].map((q,z)=>mix(q,sections[j+1][z],f));
    for(let a=0;a<=S;a++){
      const q=a/S*TAU,back=Math.max(0,-Math.cos(q));
      // Trapezius/shoulder blades and gathered fabric at waist, stitched back seam.
      const blades=back*.033*Math.exp(-Math.pow((y-.77)/.11,2))*Math.pow(Math.abs(Math.sin(q)),1.25);
      const folds=(Math.sin(t*TAU*6.4+Math.sin(q*3)*1.3)*.009+Math.sin(t*TAU*12+q*4)*.004)*(.4+.6*Math.sin(Math.PI*t));
      const spine=back*.009*Math.exp(-Math.pow(Math.sin(q)/.19,2));
      const x=cx+Math.cos(q)*(rx+folds+blades-spine),z=Math.sin(q)*(rz+folds*.66);
      pts.push(x,y,z);uv.push(a/S,t);
    }
  }
  for(let i=0;i<R;i++)for(let a=0;a<S;a++){let b=i*(S+1)+a;idx.push(b,b+S+1,b+1,b+1,b+S+1,b+S+2);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g;
}
function hoodGeo(){
  const g=new THREE.SphereGeometry(1,48,32),p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=Math.atan2(z,x),rear=Math.max(0,-x);
    const pleat=(.0038*Math.sin(a*5+y*10+.55*Math.cos(a*2))+.0018*Math.cos(a*11-y*18)+.0028*Math.sin(a*2+y*5))*rear;
    const drape=(1-y*y)*rear;p.setXYZ(i,.105+x*(.131+pleat)-.007*drape*Math.sin(z*3.1),1.057+y*(.157+pleat),z*(.139+pleat)+.006*drape);
  }p.needsUpdate=true;g.computeVertexNormals();return g;
}
function panel(side,back=true){
  const P=[],UV=[],I=[],rows=28,cols=24;
  for(let r=0;r<=rows;r++)for(let j=0;j<=cols;j++){
    const t=r/rows,u=j/cols,spread=.205+.145*t-.035*Math.sin(t*Math.PI),z=side*(.015+u*spread+.020*t*t*Math.sin(u*5+side));
    const fold=(.008+.038*t)*Math.sin(u*TAU*2.1+t*4.0+side*.9)+(.005+.015*t)*Math.sin(u*TAU*4.2-t*5.5+side);
    const wind=back?(.012+.020*t)*Math.sin(t*6+u*3+side*.9):0;
    const x=-.097-.105*t-.16*t*t+fold*(.42+.58*t)+wind+.062*t*t*Math.cos(u*2.4+side)-.015*Math.sin(t*6.8+u*3.2);
    const y=.882-(side<0?.56:.451)*t+(Math.sin(u*8+side*.8)*.045+.020*Math.sin(u*16+side))*t*t*t-.035*t*Math.sin(u*Math.PI);
    P.push(x,y,z);UV.push(u,t);
  }
  for(let y=0;y<rows;y++)for(let j=0;j<cols;j++){const a=y*(cols+1)+j;I.push(a,a+1,a+cols+1,a+1,a+cols+2,a+cols+1);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(UV,2));g.setIndex(I);g.computeVertexNormals();return g;
}

export function createRiderV3(){
  const group=new THREE.Group();group.name='Original desert rider v3';
  const texturesA=texturePack('cloth'),texturesB=texturePack('leather',384);
  const cloth=new THREE.MeshStandardMaterial({name:'Weathered woven cloth',color:0xffffff,vertexColors:true,...texturesA,normalScale:new THREE.Vector2(.72,.72),roughness:.91,metalness:0,side:THREE.DoubleSide});
  const leather=new THREE.MeshStandardMaterial({name:'Dusty worn leather',color:0xffffff,vertexColors:true,...texturesB,normalScale:new THREE.Vector2(.47,.47),roughness:.78,metalness:0,side:THREE.DoubleSide});
  const metal=new THREE.MeshStandardMaterial({name:'Brushed dull tool iron',color:0xffffff,vertexColors:true,roughness:.59,metalness:.77});
  const dark=new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.86,metalness:0});
  const materials={cloth,leather,metal,dark}, geometries=[],builders=new Map();
  // Poly Haven CC0 1.0 rough_linen (1024x1026) and brown_leather (1024²).
  // Verified source URLs, official hashes and license in src/assets/pbr/SOURCES.json.
  // Static URL imports let Vite bundle the local files, not a network dependency.
  let disposed=false,assetMapsLoaded=0;
  const officialTextures=[];
  if(typeof document!=='undefined'){
    const loader=new THREE.TextureLoader();
    function official(url,space,repeat,mat,key){
      const t=loader.load(url.href,(loaded)=>{
        if(disposed){loaded.dispose();return;}
        loaded.colorSpace=space;loaded.wrapS=loaded.wrapT=THREE.RepeatWrapping;loaded.repeat.set(...repeat);
        loaded.anisotropy=8;loaded.needsUpdate=true;mat[key]=loaded;mat.needsUpdate=true;assetMapsLoaded++;
      },undefined,()=>{});officialTextures.push(t);
    }
    // De-saturate the original blue linen in shader; our original gray-brown garment
    // vertex colors remain the albedo dye, while the photograph supplies woven detail.
    cloth.onBeforeCompile=(shader)=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#ifdef USE_MAP
        vec4 sampledDiffuseColor=texture2D(map,vMapUv);
        float linen=dot(sampledDiffuseColor.rgb,vec3(.2126,.7152,.0722));
        sampledDiffuseColor.rgb=vec3(clamp(.17+linen*1.25,.27,.97));
        diffuseColor*=sampledDiffuseColor;
      #endif`);
    };cloth.customProgramCacheKey=()=> 'rider-v3-cc0-neutral-linen-v1';
    official(new URL('./assets/pbr/cloth-diffuse.jpg',import.meta.url),THREE.SRGBColorSpace,[1.7,2.1],cloth,'map');
    official(new URL('./assets/pbr/cloth-normal.jpg',import.meta.url),THREE.NoColorSpace,[1.7,2.1],cloth,'normalMap');
    official(new URL('./assets/pbr/cloth-rough.jpg',import.meta.url),THREE.NoColorSpace,[1.7,2.1],cloth,'roughnessMap');
    official(new URL('./assets/pbr/worm-normal.png',import.meta.url),THREE.NoColorSpace,[1.6,1.7],leather,'normalMap');
    official(new URL('./assets/pbr/worm-rough.jpg',import.meta.url),THREE.NoColorSpace,[1.6,1.7],leather,'roughnessMap');
  }
  function newPart(name,position=[0,0,0],parent=group){
    const g=new THREE.Group();g.name=name;g.position.set(...position);parent.add(g);builders.set(g,new Map());return g;
  }
  const fixed=newPart('body & boots'),upper=newPart('coat tails',[0,.57,0]),arms=[],tails=[];
  function collect(target,g,material,color,position=[0,0,0],scale=[1,1,1],quaternion=null,worldY=0){
    if(g.index){const ng=g.toNonIndexed();g.dispose();g=ng;}
    if(!g.attributes.normal)g.computeVertexNormals();
    if(!g.attributes.uv){const uv=new Float32Array(g.attributes.position.count*2);for(let i=0;i<g.attributes.position.count;i++){uv[i*2]=g.attributes.position.getZ(i)*3;uv[i*2+1]=g.attributes.position.getY(i)*3;}g.setAttribute('uv',new THREE.BufferAttribute(uv,2));}
    g.applyMatrix4(new THREE.Matrix4().compose(V(...position),quaternion||new THREE.Quaternion(),V(...scale)));
    const p=g.attributes.position,c=new THREE.Color(color),cs=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i)+worldY,z=p.getZ(i),wear=.92+.06*Math.sin(x*38+y*47+z*19)+.035*Math.cos(y*63-z*27);
      const dust=clamp((.34-y)*1.7,0,.38)*(material==='metal'?0:.7);
      const darken=material==='dark'?.9:1;
      cs[i*3]=mix(c.r*wear*darken,.44,dust);cs[i*3+1]=mix(c.g*wear*darken,.33,dust);cs[i*3+2]=mix(c.b*wear*darken,.22,dust);
    }g.setAttribute('color',new THREE.BufferAttribute(cs,3));
    const by=builders.get(target);if(!by.has(material))by.set(material,[]);by.get(material).push(g);
  }
  const sphere=(target,p,size,mat,col)=>collect(target,new THREE.SphereGeometry(1,32,24),mat,col,p,size);
  const tube=(target,pts,r,mat,col,seg=48,rad=12)=>collect(target,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p=>V(...p)),false,'centripetal'),seg,r,rad,false),mat,col);
  const rounded=(target,p,size,rad,mat,col,rot=null)=>collect(target,new RoundedBoxGeometry(...size,5,rad),mat,col,p,[1,1,1],rot);
  const ring=(target,p,R,r,mat,col,scale=[1,1,1])=>{const g=new THREE.TorusGeometry(R,r,12,40);g.rotateX(Math.PI/2);collect(target,g,mat,col,p,scale);};
  const rod=(target,a,b,r,mat,col)=>{
    const av=V(...a),bv=V(...b),dv=bv.clone().sub(av),g=new THREE.CylinderGeometry(r,r,dv.length(),16,3,false);
    collect(target,g,mat,col,av.clone().add(bv).multiplyScalar(.5).toArray(),[1,1,1],new THREE.Quaternion().setFromUnitVectors(Y,dv.normalize()));
  };
  function softStrap(target,points,width,color){
    const curve=new THREE.CatmullRomCurve3(points.map(p=>V(...p)),false,'centripetal');
    const positions=[],uv=[],indices=[],left=[],right=[],steps=44,across=6;
    for(let i=0;i<=steps;i++){
      const t=i/steps,p=curve.getPointAt(t),dir=curve.getTangentAt(t);
      // The broad ribbon lies in the back tangent plane, its edges round into fabric.
      let zdir=V(0,dir.z,-dir.y).normalize();if(zdir.lengthSq()<.001)zdir=V(0,0,1);
      for(let j=0;j<=across;j++){
        const u=j/across,offset=(u-.5)*width*(.96+.06*Math.sin(t*8));
        const v=p.clone().addScaledVector(zdir,offset);v.x-=.005*Math.sin(Math.PI*u)*(.7+.3*Math.sin(t*Math.PI));
        positions.push(v.x,v.y,v.z);uv.push(u,t*4);
        if(j===0)left.push(v.toArray());if(j===across)right.push(v.toArray());
      }
    }
    for(let i=0;i<steps;i++)for(let j=0;j<across;j++){const a=i*(across+1)+j,b=a+1,c=a+across+1;indices.push(a,c,b,b,c,c+1);}
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();
    collect(target,g,'leather',color);
    // Fine worn seam thread (not raised pipe/hardware) on both strap borders.
    tube(target,left,.0018,'cloth',0x807260,40,5);tube(target,right,.0018,'cloth',0x746858,40,5);
  }
  // Broad shoulders, defined shoulder blades, waist gathering and natural garment volume.
  collect(fixed,torsoLoft(),'cloth',0x746d5e);
  sphere(fixed,[-.01,.49,0],[.143,.125,.182],'cloth',0x645d50);
  collect(fixed,hoodGeo(),'cloth',0x797163);
  // A second loosely wrapped cloth flap around the rear hood, thin and asymmetric.
  const hp=[],hu=[],hi=[],hn=36,hm=13;
  for(let i=0;i<=hn;i++)for(let j=0;j<=hm;j++){
    const a=.65+i/hn*(TAU-1.3),t=j/hm,rr=.130+.006*Math.sin(a*3+t*4)+.006*Math.sin(t*TAU+.6*a);
    hp.push(.104+Math.cos(a)*rr,1.078-t*.155+.009*Math.sin(a*3+t*5),Math.sin(a)*rr);
    hu.push(i/hn,t);
  }
  for(let i=0;i<hn;i++)for(let j=0;j<hm;j++){const a=i*(hm+1)+j,b=a+1,c=a+hm+1,d=c+1;hi.push(a,c,b,b,c,d);}
  const wrapG=new THREE.BufferGeometry();wrapG.setAttribute('position',new THREE.Float32BufferAttribute(hp,3));wrapG.setAttribute('uv',new THREE.Float32BufferAttribute(hu,2));wrapG.setIndex(hi);wrapG.computeVertexNormals();collect(fixed,wrapG,'cloth',0x736a5b);
  sphere(fixed,[.175,1.045,0],[.064,.103,.105],'dark',0x3c3a33); // shaded face, only front visible
  for(let i=0;i<4;i++)ring(fixed,[.044,.932-i*.023,0],.108+i*.012,.016,'cloth',i%2?0x807666:0x615b50,[.82,1,1.05]);
  tube(fixed,[[.043,1.206,0],[-.024,1.174,0],[-.035,1.097,0],[-.029,1.012,0],[.006,.936,0]],.006,'cloth',0x4e493f);
  // Back panel seams: narrow piping and shoulder stitching, not a geometric armor block.
  for(const side of [-1,1]){
    tube(fixed,[[-.055,.86,side*.191],[-.121,.795,side*.15],[-.151,.716,side*.11],[-.147,.636,side*.10],[-.132,.565,side*.12]],.007,'cloth',0x4e4b40);
    softStrap(fixed,[[-.095,.869,side*.157],[-.143,.792,side*.159],[-.151,.724,side*.131],[-.151,.647,side*.095],[-.132,.555,side*.123]],.034,0x51483b);
    // Strap disappears beneath gathered shoulder fabric rather than ending in a rigid plate.
    collect(fixed,sweep([[.022,.873,side*.140],[-.041,.856,side*.186],[-.094,.821,side*.18]],[[.054,.053],[.058,.047],[.028,.038]],{segments:24,sides:20,fold:.07,frequency:3.7,taperEnds:true}),'cloth',0x746b5b);
  }
  ring(fixed,[-.02,.533,0],.175,.022,'leather',0x493f32,[.79,1,1.12]);
  rounded(fixed,[-.174,.537,0],[.043,.064,.088],.009,'metal',0x807362);
  // Worn satchels and small stitched closures, independently shaded.
  for(const side of [-1,1]){
    rounded(fixed,[-.11,.508,side*.19],[.13,.115,.092],.024,'leather',0x5b5040);
    rounded(fixed,[-.171,.556,side*.19],[.028,.048,.094],.01,'cloth',0x6d614e);
    tube(fixed,[[-.195,.549,side*.243],[-.209,.517,side*.244],[-.198,.476,side*.239]],.004,'cloth',0x8e8068);
    // Natural bent leg profile from hip through knee and calf to ankle, continuously lofted.
    const legPts=[[-.025,.517,side*.133],[.061,.415,side*.237],[.189,.252,side*.351],[.067,.159,side*.379],[-.199,.084,side*.407]];
    collect(fixed,sweep(legPts,[[.091,.089],[.099,.092],[.083,.078],[.071,.074],[.052,.055]],{segments:58,sides:30,fold:.095,frequency:7.3,phase:side*.9}),'cloth',0x70695b);
    sphere(fixed,[.195,.252,side*.354],[.069,.059,.071],'leather',0x5e574a);
    tube(fixed,[[.183,.276,side*.30],[.218,.252,side*.355],[.178,.218,side*.405]],.006,'cloth',0x8b806b);
    // Rear boots: rounded heel, shaped toe, raised sole, wrapped ankle and seams.
    const bootPath=[[-.286,.074,side*.406],[-.194,.073,side*.406],[-.069,.049,side*.41],[.035,.045,side*.413]];
    collect(fixed,sweep(bootPath,[[.043,.052],[.064,.068],[.046,.070],[.019,.042]],{segments:35,sides:28,fold:.015,frequency:4,taperEnds:true}),'leather',0x51483a);
    // Shaped dark outsole follows the actual heel/toe contour, not a floating platform.
    const outsoleShape=new THREE.Shape();
    outsoleShape.moveTo(-.248,-.029);outsoleShape.quadraticCurveTo(-.278,0,-.248,.032);
    outsoleShape.bezierCurveTo(-.197,.055,-.098,.061,-.032,.053);outsoleShape.quadraticCurveTo(.042,.046,.041,0);
    outsoleShape.quadraticCurveTo(.040,-.046,-.032,-.053);outsoleShape.bezierCurveTo(-.098,-.057,-.197,-.052,-.248,-.029);
    const soleG=new THREE.ExtrudeGeometry(outsoleShape,{depth:.012,bevelEnabled:true,bevelThickness:.003,bevelSize:.004,bevelSegments:2,curveSegments:20});
    soleG.rotateX(-Math.PI/2);collect(fixed,soleG,'dark',0x373329,[0,.002,side*.407]);
    for(let j=0;j<3;j++){
      const x=-.176+j*.053;rod(fixed,[x,.084,side*.369],[x+.019,.083,side*.448],.004,'cloth',0x978770);
    }
    ring(fixed,[-.215,.092,side*.407],.053,.012,'leather',0x5f5343,[1.12,1,1]);
    // A coat tail is a continuous cloth surface, hanging over the hip without floating.
    const g=panel(side);g.translate(0,-.57,0);const flap=newPart('Free coat tail '+side,[0,0,0],upper);tails.push({flap,side});collect(flap,g,'cloth',side<0?0x807767:0x71695a);
    tube(fixed,[[-.14,.575,side*.18],[-.23,.48,side*.225],[-.30,.415,side*.237]],.005,'cloth',0x514b40);
  }
  for(const side of [-1,1]){
    const shoulder=[.035,.843,side*.193],arm=newPart('Articulated hook arm '+side,shoulder);arms.push({arm,side});
    const local=p=>[p[0]-shoulder[0],p[1]-shoulder[1],p[2]-shoulder[2]];
    const armPts=[[.035,.843,side*.193],[.066,.797,side*.305],[.155,.684,side*.47],[.297,.742,side*.565],[.462,.799,side*.647]].map(local);
    collect(arm,sweep(armPts,[[.071,.068],[.064,.062],[.057,.055],[.051,.047],[.033,.036]],{segments:56,sides:28,fold:.10,frequency:7.2,phase:side}), 'cloth',0x777061);
    const elbow=local([.153,.686,side*.47]);sphere(arm,elbow,[.059,.047,.053],'leather',0x5e5648);
    const wrist=local([.455,.798,side*.643]);sphere(arm,wrist,[.049,.038,.039],'leather',0x524a3d);
    const hand=local([.493,.811,side*.661]);sphere(arm,hand,[.059,.042,.041],'leather',0x493f34);
    // Five curved glove digits wrap around the tool grip. A short thumb crosses it.
    for(let digit=0;digit<4;digit++){
      const dz=side*(.017+digit*.014);
      const pts=[[.486,.827,side*.648+dz],[.523,.830,side*.649+dz],[.539,.804,side*.652+dz],[.517,.785,side*.651+dz]].map(local);
      tube(arm,pts,.010,'leather',0x4d4439,18,10);
    }
    tube(arm,[[.47,.829,side*.645],[.490,.850,side*.655],[.51,.826,side*.677]].map(local),.014,'leather',0x514637,18,12);
    // Straight iron shaft under gloved hand with a padded grip, subtle end-ring and curved hook.
    const rodA=local([.452,.80,side*.642]),rodB=local([1.34,.235,side*1.18]);
    rod(arm,rodA,rodB,.017,'metal',0x625c50);
    rod(arm,local([.426,.816,side*.629]),local([.608,.701,side*.734]),.025,'leather',0x3f392f);
    const hook=[[1.34,.235,side*1.18],[1.47,.160,side*1.25],[1.51,.061,side*1.30],[1.465,.008,side*1.34],[1.36,.035,side*1.35]].map(local);
    tube(arm,hook,.019,'metal',0x696052,36,16);
    const end=local([1.36,.035,side*1.35]);sphere(arm,end,[.016,.017,.016],'metal',0x817566);
  }
  // Merge each articulated body region by material; expensive mesh detail remains only
  // in the film tier, but material batching avoids hundreds of component draw calls.
  for(const [part,by] of builders){
    for(const [mat,items] of by){
      const g=mergeGeometries(items,false);
      for(const item of items)item.dispose();
      if(!g)throw new Error('Rider V3 merge failed: '+part.name+'/'+mat);
      g.computeBoundingBox();g.computeBoundingSphere();geometries.push(g);
      const mesh=new THREE.Mesh(g,materials[mat]);mesh.name=part.name+' '+mat;mesh.castShadow=true;mesh.receiveShadow=true;part.add(mesh);
    }
  }
  function update({bank=0,time=0,drifting=false,airborne=false,boosting=false,diving=false}={}){
    // Shoulder pivot and hook movement follow balance: far arm stretches, inside arm
    // retracts. Hook and hand share the same pivot so the grasp cannot separate.
    const lean=clamp(bank,-.42,.42),wind=boosting?.16:airborne?.11:.035;
    for(const {arm,side} of arms){
      // Continuous in bank: arms spread/pull in any turn, not only drift.
      const pose=armPose(side,lean,{airborne,boosting});
      arm.rotation.set(side*(.012*Math.sin(time*5.9+side))+pose.spread,pose.yaw+.009*Math.sin(time*4.8+side),pose.roll+pose.lift+.012*Math.sin(time*4.2+side));
    }
    upper.rotation.z=wind+.060*Math.sin(time*8.2)+(diving?-.055:0)+Math.abs(lean)*.075;
    upper.rotation.x=clamp(-lean*.16+.030*Math.sin(time*7.3),-.20,.20);
    for(const {flap,side} of tails){
      flap.rotation.z=.07*Math.sin(time*6.4+side*.9)+(boosting?.04:0)+Math.abs(lean)*.04;
      flap.rotation.x=side*.033*Math.sin(time*5.2+side*.6)-lean*.07;
      flap.rotation.y=side*(.022+.031*Math.sin(time*8.1+side*1.7));
    }
  }
  function dispose(){
    disposed=true;for(const t of officialTextures)t.dispose();
    for(const g of geometries)g.dispose();
    for(const m of Object.values(materials))m.dispose();
    for(const p of [texturesA,texturesB])for(const t of Object.values(p))t.dispose();
    group.clear();
  }
  function getRiderMetrics(){
    let triangles=0,meshes=0;group.traverse(o=>{if(o.isMesh){meshes++;triangles+=(o.geometry.index?o.geometry.index.count:o.geometry.attributes.position.count)/3;}});
    const box=new THREE.Box3().setFromObject(group);return {triangles,meshes,assetMapsLoaded,min:box.min.toArray(),max:box.max.toArray()};
  }
  return {group,update,dispose,getRiderMetrics};
}
