// Shared deterministic height field for rendering and riding physics.
export function terrainHeight(x,z) {
  const u=x*.83+z*.55,v=z*.83-x*.55;
  const wave=.5+.5*Math.sin(u*.086+Math.sin(v*.042)*1.82+Math.cos(v*.021+u*.016)*1.05);
  const ridge=(wave**2.2-.43)*6.0;
  const swell=Math.sin(v*.049+Math.cos(u*.041)*1.1)*1.35;
  return ridge+swell+Math.sin(u*.162+v*.057)*.36+Math.sin(x*.043-z*.071)*.44;
}
export function terrainSlope(x,z){
  const h=.25,inv=1/(2*h);
  return {x:(terrainHeight(x+h,z)-terrainHeight(x-h,z))*inv,z:(terrainHeight(x,z+h)-terrainHeight(x,z-h))*inv};
}
