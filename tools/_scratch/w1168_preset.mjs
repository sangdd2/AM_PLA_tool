import '../../src/runtime/sequence_presets.js';
import fs from 'node:fs';
import { resolvePreset, handoverOf } from '../../src/shared/introoutro.js';
const p = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')).base;
for (const id of ['fun', 'fun3', 'airport']) { const r = resolvePreset(p, undefined, id); console.log(id, 'intro scenes', r.intro.scenes.length, r.intro.scenes.map((s) => s.kind + '@' + s.at + '+' + (s.dur || 0)).join(' '), 'handover', handoverOf(r), 'outro', r.outro.scenes.length); }
console.log('active', p.introOutro.active, 'resolved', resolvePreset(p).intro.scenes.length);
