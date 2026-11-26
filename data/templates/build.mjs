#!/usr/bin/env node
// Builds data/templates/thomoc_map1.project.json (SHELL), the single template of ThoMoc Studio: Map_1 = the airport of
// Assets/Scenes/Map4.unity. Run: node data/templates/build.mjs [--check]
//   base     : the airport gameplay's default level (SIM: src/games/airport/level.js) + data/airport_layout.json when SCENE
//              has written it + the Map4 Main Camera as view.camera.gameplay (data/scene_graph.json environment.camera).
//   variants : "Nhanh" (planes every 1 s, $30 start) only patches params: the base stays Unity-faithful.
// --check: exit 1 when the file on disk differs from what this script would write.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectFromLevel, eulerFromQuat } from '../../src/shared/index.js';
import { loadGameplay } from '../../src/games/loader.js';
import { getGameplay } from '../../src/shared/gameplay.js';
import { DEFAULT_STEPS } from '../../src/runtime/sequence_rules.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(HERE, '..');
const NOW = '2026-11-19T00:00:00.000Z';
const readOpt = (rel) => (fs.existsSync(path.join(DATA, rel)) ? JSON.parse(fs.readFileSync(path.join(DATA, rel), 'utf8')) : null);

await loadGameplay('airport');

export function map1Level() {
  const L = getGameplay({ gameplay: 'airport' }).defaultLevel();
  L.name = 'Map_1 Sân bay';
  const layout = readOpt('airport_layout.json');
  if (layout && Array.isArray(layout.slots) && Array.isArray(layout.gates)) L.layout = layout;
  // PAIntroCamera.gameplayPoint (Map4.unity:11574-11575, Transform 1494562820) + gameplayFOV 40 (Map4.unity:8960): the pose the
  // intro returns to. The Main Camera transform itself is only the intro start.
  L.view = { camera: { gameplay: { pos: [-250, 323, -110], rot: eulerFromQuat([0.39044833, 0.34682897, -0.161729, 0.8373192]).map((v) => Math.round(v * 1000) / 1000), fov: 40, orthographic: true, orthographicSize: 150 } } };
  L.ui = { theme: 'lumber_classic', lang: 'en', strings: { cta: 'Play now', 'endcard.title': 'Build your airport empire!', 'endcard.retry': 'Play again' } };
  L.config = { ad: { ctaText: 'Play now', storeUrlIos: '', storeUrlAndroid: '', endCard: { afterSeconds: 0, afterTaps: 0, tap: 'card' } } };
  // EDITOR (docs/EDITOR.md): Map4's tutorial as editable steps, the airport intro/outro preset (Unity cameras)
  L.tutorial = { enabled: true, steps: JSON.parse(JSON.stringify(DEFAULT_STEPS)) };
  L.introOutro = { active: 'airport', presets: {} };
  // the author's tuned settings (exported from the studio, layout excluded: it always comes from the scene) are the defaults
  const U = readOpt('templates/user_default.json');
  return U ? { ...JSON.parse(JSON.stringify(U.base)), ...(L.layout ? { layout: L.layout } : {}) } : L;
}

export function buildTemplate() {
  const p = projectFromLevel(map1Level(), 'thomoc_map1', { id: 'thomoc_map1', name: 'ThoMoc Map_1 (Sân bay)', now: NOW });
  for (const o of ['portrait', 'landscape']) p.base.view.layouts[o].hud.timer.visible = false; // no session timer (params.timeLimit 0)
  p.meta = { notes: 'Map_1 = sân bay của Map4.unity: máy bay đỗ, nhân viên đổ xăng, khách lên máy bay, thu tiền, mở khóa chỗ đỗ / cổng.' };
  const U = readOpt('templates/user_default.json');
  if (U) p.meta.publish = JSON.parse(JSON.stringify(U.publish));
  p.variants = U ? JSON.parse(JSON.stringify(U.variants)) : [{ id: 'nhanh', name: 'Nhanh', description: 'Máy bay đến mỗi 1 s, có sẵn $30.', color: '#ffb41f', patch: { params: { planeSpawnInterval: 1, startingCash: 30 } } }];
  return p;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = path.join(HERE, 'thomoc_map1.project.json');
  const text = JSON.stringify(buildTemplate(), null, 1) + '\n';
  if (process.argv.includes('--check')) {
    const same = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text;
    console.log(same ? 'template up to date' : 'template differs: run node data/templates/build.mjs');
    process.exit(same ? 0 : 1);
  }
  fs.writeFileSync(file, text);
  console.log(`wrote ${path.relative(process.cwd(), file)} (${text.length} B)`);
}
