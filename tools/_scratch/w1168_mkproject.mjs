// scratch GPA-1168..1172: build a Map_02_Noel project json (same as Studio setMap: base = mapBaseLevel) for export-cli.
// usage: node tools/_scratch/w1168_mkproject.mjs <out.project.json>
import fs from 'node:fs';
import { registerMapBundle, mapBaseLevel } from '../../src/shared/maps.js';
import { makeMap2Noel, NOEL_ID } from '../../src/shared/map2_noel.js';
import { applyMergePatch } from '../../src/shared/project.js';
const b2 = JSON.parse(fs.readFileSync(new URL('../../data/maps/map2/map2.json', import.meta.url), 'utf8'));
registerMapBundle('map2', b2); registerMapBundle(NOEL_ID, makeMap2Noel(b2));
const p = JSON.parse(fs.readFileSync(new URL('../../data/templates/thomoc_map1.project.json', import.meta.url), 'utf8'));
p.map = NOEL_ID; p.name = 'Map_02_Noel';
p.base = mapBaseLevel(p.base, NOEL_ID, applyMergePatch);
if (process.argv[3] === 'plain') { p.base.noel.warm = { enabled: false }; p.base.noel.planes = { enabled: false }; } // 'before' build: no warm light, no plane decor
fs.writeFileSync(process.argv[2], JSON.stringify(p));
console.log('addedNodes', p.base.addedNodes.length, 'noel', !!p.base.noel, 'name', p.base.name);
