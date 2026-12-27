// Persisted user preferences (graphics quality). Storage access is guarded so
// private mode / disabled storage never breaks the game.
export const QUALITY_KEY='sandmaw.quality';
export const VALID_QUALITIES=['high','medium','low','ultra','compat'];
export const DEFAULT_QUALITY='high';

function safeStorage(storage){
  if(storage!==undefined)return storage;
  try{return globalThis.localStorage??null;}catch{return null;}
}

export function loadQualityPreference(storage){
  try{
    const v=safeStorage(storage)?.getItem(QUALITY_KEY);
    return VALID_QUALITIES.includes(v)?v:null;
  }catch{return null;}
}

export function saveQualityPreference(value,storage){
  if(!VALID_QUALITIES.includes(value))return false;
  try{const s=safeStorage(storage);if(!s)return false;s.setItem(QUALITY_KEY,value);return true;}
  catch{return false;}
}

// Priority: explicit URL parameter (?compat=1 / ?quality=x) > saved choice > default.
export function resolveQualityPreference(search,storage){
  if(search?.get?.('compat')==='1')return 'compat';
  const requested=search?.get?.('quality');
  if(VALID_QUALITIES.includes(requested))return requested;
  return loadQualityPreference(storage)||DEFAULT_QUALITY;
}

// Sound effects on/off. Default ON; only an explicit saved '0' turns it off.
export const SFX_KEY='sandmaw.sfx';

export function loadSfxPreference(storage){
  try{return safeStorage(storage)?.getItem(SFX_KEY)!=='0';}catch{return true;}
}

export function saveSfxPreference(enabled,storage){
  try{const s=safeStorage(storage);if(!s)return false;s.setItem(SFX_KEY,enabled?'1':'0');return true;}
  catch{return false;}
}

// Single source of truth for SFX button state, so label/aria-pressed/text
// always derive from the real audio switch.
export function sfxViewState(enabled){
  const on=!!enabled;
  return {pressed:String(on),label:on?'关闭音效':'开启音效',text:on?'SFX ON':'SFX OFF',muted:!on};
}
