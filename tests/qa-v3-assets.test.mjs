import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {createRiderV3} from '../src/rider-v3.js';import {createWormV3} from '../src/worm-v3.js';import {createDesertV3} from '../src/desert-v3.js';
test('all nine local photographic CC0 PBR maps match documented source checksums',()=>{
 const root=new URL('../src/assets/pbr/',import.meta.url);
 const s=JSON.parse(readFileSync(new URL('SOURCES.json',root),'utf8'));assert.equal(s.license,'CC0 1.0 Universal');assert.equal(s.assets.length,9);
 for(const a of s.assets){const b=readFileSync(new URL(a.file,root));assert.equal(b.length,a.bytes);assert.equal(createHash('md5').update(b).digest('hex'),a.official_md5);assert.equal(createHash('sha256').update(b).digest('hex'),a.verified_sha256);}
});
test('independent cinematic rider, worm and desert modules import as production constructors',()=>{
 assert.equal(typeof createRiderV3,'function');assert.equal(typeof createWormV3,'function');assert.equal(typeof createDesertV3,'function');
});
