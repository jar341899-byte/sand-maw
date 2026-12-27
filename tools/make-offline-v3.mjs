#!/usr/bin/env node
// Bundle a built Vite static game into one independently openable HTML file.
// Usage: node tools/make-offline-v3.mjs [projectDir] [outputHtml]
import { readFile, writeFile, stat, mkdir, readdir } from 'node:fs/promises';
import { resolve, dirname, extname, relative, isAbsolute, sep } from 'node:path';
import { createHash } from 'node:crypto';

const root = resolve(process.argv[2] || '.');
const dist = resolve(root, 'dist');
const output = resolve(process.argv[3] || resolve(root, 'Sand-Maw-offline.html'));
const within = (base, p) => { const r = relative(base, p); return !isAbsolute(r) && r !== '..' && !r.startsWith('..'+sep); };
if (within(dist, output)) throw new Error('Offline output must be outside dist');
const input = resolve(dist, 'index.html');
let html = await readFile(input, 'utf8');
const MIME = {'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon','.gif':'image/gif','.avif':'image/avif','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.otf':'font/otf','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.bin':'application/octet-stream'};
const kept = v => !v || /^(data:|blob:|#)/i.test(v);
function local(v, parent = input) {
  if (kept(v)) return null;
  if (/^(?:[a-z]+:|\/\/)/i.test(v)) throw new Error(`External asset prevents offline use: ${v}`);
  const clean = decodeURIComponent(v.split(/[?#]/)[0]);
  const p = clean.startsWith('/') ? resolve(dist, '.'+clean) : resolve(dirname(parent), clean);
  if (!within(dist,p)) throw new Error(`Asset escapes dist: ${v}`);
  return p;
}
function attr(s,name) { return s.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,'i'))?.slice(1).find(x=>x!==undefined); }
async function replaceAsync(s, pattern, fn) {
  let at=0, out='';
  for (const m of s.matchAll(pattern)) { out+=s.slice(at,m.index)+await fn(...m); at=m.index+m[0].length; }
  return out+s.slice(at);
}
let embedded = 0;
async function dataUri(v, parent=input) {
  const p=local(v,parent); if(!p) return v;
  const type=MIME[extname(p).toLowerCase()] || 'application/octet-stream';
  embedded++;
  return `data:${type};base64,${(await readFile(p)).toString('base64')}`;
}

// Some Vite builds intentionally emit external PBR textures instead of repeating
// very large data URLs inside JS. Resolve only real, emitted local assets, then
// substitute each exact URL literal with a deduplicated data-URI table entry.
// Both direct path strings and new URL(path, import.meta.url) work because data:
// is an absolute URL; no network, Blob lifetime, fetch shim, or service worker.
const JS_ASSET_TABLE='__SAND_MAW_OFFLINE_ASSETS_V3__';
const jsAssetReceipts=[];
const toWeb=p=>p.split(sep).join('/');
const escapeRx=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
async function enumerateAssets(dir){
  const out=[];
  for(const entry of await readdir(dir,{withFileTypes:true})){
    const p=resolve(dir,entry.name);
    if(entry.isSymbolicLink())throw new Error(`Unexpected symlink in dist: ${p}`);
    if(entry.isDirectory()){
      if(!entry.name.startsWith('.'))out.push(...await enumerateAssets(p));
    }else if(entry.isFile() && MIME[extname(entry.name).toLowerCase()])out.push(p);
  }
  return out.sort();
}
async function inlineJsAssets(js,scriptPath){
  if(js.includes(JS_ASSET_TABLE))throw new Error('Offline data-table symbol already appears in emitted source');
  const entries=[];
  for(const p of await enumerateAssets(dist)){
    const fromRoot=toWeb(relative(dist,p)), fromScript=toWeb(relative(dirname(scriptPath),p));
    const candidates=new Set([fromRoot,'./'+fromRoot,'/'+fromRoot,fromScript]);
    if(!fromScript.startsWith('.'))candidates.add('./'+fromScript);
    // URI-encoded filenames can appear in build output. Query/fragment suffixes
    // are accepted, because the referenced local bytes are identical; hashes
    // in image URLs do not change texture pixels.
    for(const v of [...candidates])candidates.add(encodeURI(v));
    const names=[...candidates].filter(Boolean).sort((a,b)=>b.length-a.length);
    const expr=new RegExp('(["\'`])(?:'+names.map(escapeRx).join('|')+')(?:[?#][^"\'`\\s]*)?\\1','g');
    if(!expr.test(js))continue;
    expr.lastIndex=0;
    const bytes=await readFile(p),mime=MIME[extname(p).toLowerCase()];
    const i=entries.length;
    entries.push(`data:${mime};base64,${bytes.toString('base64')}`);
    let used=0;
    js=js.replace(expr,()=>{used++;return `${JS_ASSET_TABLE}[${i}]`;});
    jsAssetReceipts.push({file:fromRoot,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),literalReplacements:used});
    embedded++;
  }
  // Refuse an unexplained local raster/model/texture URL. This catches changed
  // asset output layouts instead of silently shipping a file://-broken game.
  const leftover=js.match(/(["'`])(?:\.\.?\/|\/)?assets\/[a-zA-Z0-9_.%\/-]+\.(?:png|jpe?g|webp|svg|avif|gif|ico|woff2?|ttf|glb|gltf|bin)(?:[?#][^"'`\s]*)?\1/i);
  if(leftover)throw new Error(`Unresolved emitted JS asset URL: ${leftover[0]}`);
  return entries.length?`const ${JS_ASSET_TABLE}=Object.freeze(${JSON.stringify(entries)});\n${js}`:js;
}

html=await replaceAsync(html, /<script\b([^>]*)>\s*<\/script\s*>/gi, async (tag, attrs)=>{
  const src=attr(attrs,'src'); if(!src) return tag;
  const p=local(src); if(!p) throw new Error(`Unexpected script src ${src}`);
  let js=await readFile(p,'utf8');
  // Single chunk, no unresolved import statements, as required by this packaging path.
  // Vite's static and dynamic import strategy must produce one real bundle.
  const type=attr(attrs,'type');
  if (/^\s*import\s+(?:[^('"\n]+?from\s*)?["'](?:\.?\/|https?:)/m.test(js) || /\bimport\s*\(\s*["'](?:\.?\/|https?:)/.test(js)) throw new Error('Remaining bundled import; use inlineDynamicImports and inline assets');
  js=await inlineJsAssets(js,p);
  embedded++;
  return `<script${type?` type="${type}"`:''}>\n${js.replace(/<\/script/gi,'<\\/script')}\n</script>`;
});
html=await replaceAsync(html, /<link\b([^>]*?)\/?\s*>/gi, async (tag,attrs)=>{
  const rel=attr(attrs,'rel')||'', href=attr(attrs,'href');
  if (/\b(modulepreload|preload|prefetch|preconnect|dns-prefetch)\b/i.test(rel)) return '';
  if (!href||kept(href)) return tag;
  if (/\bstylesheet\b/i.test(rel)) {
    const p=local(href); let css=await readFile(p,'utf8');
    if (/@import\b/i.test(css)) throw new Error('CSS @import still present; resolve styles during build');
    css=await replaceAsync(css, /url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]+))\s*\)/gi, async (m,a,b,c)=>`url("${await dataUri(a??b??c,p)}")`);
    embedded++;
    return `<style>${css.replace(/<\/style/gi,'<\\/style')}</style>`;
  }
  if (/\b(?:icon|apple-touch-icon|mask-icon)\b/i.test(rel)) return `<link rel="${rel}" href="${await dataUri(href)}">`;
  if (rel.toLowerCase()==='manifest') return ''; // standalone file needs no service/PWA manifest
  throw new Error(`Unexpected link resource: ${rel} ${href}`);
});
html=await replaceAsync(html, /<(img|source|video|audio|track|input)\b[^>]*>/gi, async (tag)=> {
  // srcset is not needed for the current procedural game; avoid altering a complex data-URL list.
  if (attr(tag,'srcset')&&!kept(attr(tag,'srcset'))) throw new Error('srcset requires explicit inlining during build');
  return replaceAsync(tag,/\b(src|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi, async (m, name,a,b,c)=>`${name}="${await dataUri(a??b??c)}"`);
});
if (!embedded) throw new Error('No bundled assets embedded; check dist/index.html');
await mkdir(dirname(output),{recursive:true});
await writeFile(output,html,'utf8');
console.log(JSON.stringify({file:output,bytes:(await stat(output)).size,embedded,source:input,sha256:createHash('sha256').update(html).digest('hex'),jsAssets:jsAssetReceipts}));
