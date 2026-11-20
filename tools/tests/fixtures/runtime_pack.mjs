// Test fixture: builds the asset pack that loadAssets() expects straight from data/ (no BUILD pack needed).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const b64 = (p) => fs.readFileSync(path.join(ROOT, p)).toString('base64');

export function makePack() {
  const index = read('data/models/index.json');
  const models = Object.fromEntries(index.models.map((m) => [m.id, b64(m.file)]));
  const texDir = path.join(ROOT, 'data/textures');
  // E2E7: river_zone/ holds the river zone images (the pads' cash icon, icn_cash_copy_7); the Studio pack and the export include them
  const files = fs.readdirSync(texDir).filter((f) => f.endsWith('.webp'));
  const textures = Object.fromEntries(files.map((f) => [f, b64(path.join('data/textures', f))]));
  return { models, textures, materials: read('data/materials.json'), index };
}
