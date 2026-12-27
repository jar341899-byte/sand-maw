// Conservative CSS-pixel bounds of a camera-facing world-space Sprite. Match
// Three.js perspective billboard geometry (center=.5, rotation=0, attenuation
// enabled). The transparent texture padding stays in the bound intentionally.
export function billboardBounds(viewPosition, scaleX, scaleY, projection, width, height, near, far) {
  const {x,y,z}=viewPosition, depth=-z;
  if(![x,y,z,scaleX,scaleY,width,height,near,far].every(Number.isFinite)||
      depth<=near||depth>=far||scaleX<=0||scaleY<=0||width<=0||height<=0)return null;
  const cx=((x*projection[0]+z*projection[8])/depth+1)*width/2;
  const cy=(1-(y*projection[5]+z*projection[9])/depth)*height/2;
  const rx=Math.abs(scaleX*projection[0]*width/(4*depth));
  const ry=Math.abs(scaleY*projection[5]*height/(4*depth));
  const bounds={left:cx-rx,right:cx+rx,top:cy-ry,bottom:cy+ry};
  return Object.values(bounds).every(Number.isFinite)?bounds:null;
}
export function overlaps(a,b,gap=0) {
  return a.left < b.right+gap && a.right+gap > b.left &&
         a.top < b.bottom+gap && a.bottom+gap > b.top;
}
function fits(rect,width,height,padding){
  return rect&&[rect.left,rect.right,rect.top,rect.bottom].every(Number.isFinite)&&
    rect.left>=padding&&rect.right<=width-padding&&rect.top>=padding&&rect.bottom<=height-padding&&
    rect.right>rect.left&&rect.bottom>rect.top;
}
// Keep labels tied to their owning world entity; skip the lower-ranked label
// rather than move it to a misleading position. Threats win over neutral/edible
// worms, then proximity; a small previous-frame bonus dampens tie flicker.
// Deterministic ID order resolves exact ties independently of insertion order.
export function selectVisibleLabels(candidates,width,height,{gap=5,padding=5,previous=new Set()}={}){
  const rankDistance=c=>(Number.isFinite(c.distance)?c.distance:Infinity)-(previous.has(c.id)?.8:0);
  const ordered=candidates.filter(c=>fits(c.bounds,width,height,padding)).slice().sort((a,b)=>
    Number(!!b.danger)-Number(!!a.danger)||rankDistance(a)-rankDistance(b)||
    (String(a.id)<String(b.id)?-1:String(a.id)>String(b.id)?1:0));
  const accepted=[];
  for(const c of ordered){if(!accepted.some(other=>overlaps(c.bounds,other.bounds,gap)))accepted.push(c);}
  return accepted;
}
