import fs from 'fs';
import { decodeGraph } from '../../src/runtime/world.js';
const b = JSON.parse(fs.readFileSync('data/maps/map2/map2.json'));
const g = decodeGraph({ graph: b.sceneGraph });
const kids = new Map(); for (const n of g.nodes) if (n.parentId) (kids.get(n.parentId) || kids.set(n.parentId, []).get(n.parentId)).push(n);
for (const n of g.nodes) if (/^Building_/.test(n.name) && !n.model) console.log(n.name, n.active, '->', (kids.get(n.id) || []).map((k) => `${k.name}[${k.model || ''}${k.active ? '' : ' OFF'}]`).join(', ').slice(0, 300));
