import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  RIDER_SCALE,CAMERA_HEIGHT_OFFSET,CAMERA_FOLLOW_BASE,
  cinematicFov,cinematicFollow,riderScreenFraction,
} from '../src/camera-framing.js';
const js=readFileSync(new URL('../src/visual.js',import.meta.url),'utf8');

test('rider is small on the worm, camera pulled back and raised',()=>{
  // Old framing: scale 1.0, follow 2.34, height +1.62, rider ~40% of screen.
  assert.ok(RIDER_SCALE<1&&RIDER_SCALE>=0.75,`rider scale ${RIDER_SCALE}`);
  assert.ok(CAMERA_FOLLOW_BASE>=4,`follow base ${CAMERA_FOLLOW_BASE}`);
  assert.ok(CAMERA_HEIGHT_OFFSET>1.62,`height offset ${CAMERA_HEIGHT_OFFSET}`);
});

test('rider occupies a small share of screen height in both orientations',()=>{
  for(const portrait of [false,true]){
    for(const speed of [0,20,40]){
      const f=riderScreenFraction({portrait,speed});
      assert.ok(f>=0.12&&f<=0.25,`${portrait?'portrait':'landscape'} speed ${speed}: ${f}`);
    }
  }
});

test('follow distance grows with speed and in portrait, fov widened',()=>{
  assert.ok(cinematicFollow({speed:40})>cinematicFollow({speed:0}));
  assert.ok(cinematicFollow({portrait:true})>cinematicFollow({portrait:false}));
  assert.ok(cinematicFov(true)>64&&cinematicFov(false)>58);
});

test('visual wires framing through camera-framing helpers',()=>{
  assert.match(js,/rider\.scale\.setScalar\(RIDER_SCALE\)/);
  assert.match(js,/const follow=cinematicFollow\(\{portrait,speed\}\)/);
  assert.match(js,/rideY\+CAMERA_HEIGHT_OFFSET/);
  assert.match(js,/cinematicFov\(w\/h<\.95\)/);
});
