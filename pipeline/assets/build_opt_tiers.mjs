#!/usr/bin/env node
// Quality tiers for the "Tối ưu" tab and the Model Lab (owner OPTIMIZE, docs/OPTIMIZE.md). Baked offline so the studio
// Preview, the studio export and the node export CLI all ship the SAME bytes (no simplifier / encoder in the ad or studio).
//   models   data/models/<id>.glb -> detail 75 / 50 / 25 % (gltf-transform weld + meshopt simplify + meshopt re-encode).
//            Simplify only drops triangles and unused vertices: kept vertices keep their skin indices / weights, bones and the
//            lcClips extras are untouched (skinning-safe). worker / plane_01 lock borders between parts.
//   textures data/textures/*.webp (material textures) -> 'light' (max 256 px, q 60) and 'balanced' (max 512 px, q 80);
//            the palette texture is resized with nearest-neighbour and q >= 90 (sharp colour cells).
//   audio    Unity Assets/SFX re-encoded with the same Chrome + lamejs path as pipeline/audio/convert_audio.mjs:
//            'light' 16 kHz SFX 24 kbps / BGM 24 kbps, 'balanced' 22.05 kHz SFX 32 kbps / BGM 32 kbps (mono, same trims).
// A tier entry is written only when it is smaller than the original; otherwise the original ships.
// Outputs: data/opt/index.json (bytes, tris, dims per tier) and data/opt/tiers.json = {schema, z: base64(zlib(JSON))} with
// {models:{'id@50': b64}, textures:{light:{file: b64}}, audio:{light:{id: b64}}}.
//   node pipeline/assets/build_opt_tiers.mjs [--no-audio] [--unity "/home/sangdd/Game/Tho Moc"]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization, EXTTextureWebP } from '@gltf-transform/extensions';
import { weld, simplify, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'data/opt');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
export const MODEL_LEVELS = [75, 50, 25];
export const TEX_TIERS = { light: { max: 256, q: 60 }, balanced: { max: 512, q: 80 } };
export const AUDIO_TIERS = { light: { sr: 16000, sfx: 24, bgm: 24 }, balanced: { sr: 22050, sfx: 32, bgm: 32 } };
const LOCK_BORDER = new Set(['worker', 'plane_01', 'plane_02', 'plane_05']);

const quiet = { debug() {}, info() {}, warn() {}, error: console.error };
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().setLogger(quiet).registerExtensions([KHRMeshQuantization, EXTMeshoptCompression, EXTTextureWebP])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const triCount = (doc) => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())
  .reduce((a, p) => a + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0);

async function models(blobs, index) {
  const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/models/index.json'), 'utf8')).models;
  for (const m of list) {
    const src = new Uint8Array(fs.readFileSync(path.join(ROOT, m.file)));
    const row = { bytes: src.length, tris: triCount(await io.readBinary(src)), skinned: false, levels: {} };
    for (const lv of MODEL_LEVELS) {
      const doc = await io.readBinary(src);
      row.skinned = doc.getRoot().listSkins().length > 0;
      await doc.transform(
        weld(),
        simplify({ simplifier: MeshoptSimplifier, ratio: lv / 100, error: 0.02, lockBorder: LOCK_BORDER.has(m.id) }),
        prune({ keepAttributes: true, keepLeaves: true }),
        meshopt({ encoder: MeshoptEncoder, level: 'high' }),
      );
      const out = await io.writeBinary(doc);
      const tris = triCount(doc);
      if (out.length < row.bytes && tris < row.tris) { blobs[`${m.id}@${lv}`] = Buffer.from(out).toString('base64'); row.levels[lv] = { bytes: out.length, tris }; }
    }
    index[m.id] = row;
    console.log(m.id.padEnd(20), row.tris, row.bytes, '->', MODEL_LEVELS.map((lv) => (row.levels[lv] ? `${lv}%: ${row.levels[lv].tris}t ${row.levels[lv].bytes}B` : `${lv}%: =`)).join('  '));
  }
}

async function textures(blobs, index) {
  const mats = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/materials.json'), 'utf8')).materials;
  const files = [...new Set(mats.map((m) => m.texture && m.texture.file).filter(Boolean))].sort();
  for (const tier of Object.keys(TEX_TIERS)) { blobs[tier] = {}; index[tier] = {}; }
  for (const f of files) {
    const abs = path.join(ROOT, f);
    if (!fs.existsSync(abs)) continue;
    const meta = await sharp(abs).metadata();
    const orig = fs.statSync(abs).size;
    const palette = /palette/i.test(f);
    for (const [tier, t] of Object.entries(TEX_TIERS)) {
      const size = Math.min(t.max, Math.max(meta.width, meta.height));
      const out = await sharp(abs).resize({ width: Math.min(size, meta.width), height: Math.min(size, meta.height), fit: 'inside', kernel: palette ? 'nearest' : 'lanczos3' })
        .webp({ quality: palette ? Math.max(90, t.q) : t.q, alphaQuality: 90, effort: 6 }).toBuffer({ resolveWithObject: true });
      if (out.data.length < orig) { blobs[tier][f] = out.data.toString('base64'); index[tier][f] = { bytes: out.data.length, w: out.info.width, h: out.info.height, orig, ow: meta.width, oh: meta.height }; }
    }
    console.log(f.padEnd(40), meta.width, orig, '->', Object.keys(TEX_TIERS).map((k) => (index[k][f] ? `${k} ${index[k][f].w}px ${index[k][f].bytes}B` : `${k} =`)).join('  '));
  }
}

async function audio(blobs, index) {
  const { SOUNDS, processInPage } = await import('../audio/convert_audio.mjs');
  const { chromium } = await import('playwright-core');
  const UNITY = arg('--unity', path.resolve(ROOT, '..', '..'));
  const browser = await chromium.launch({ executablePath: arg('--chrome', '/usr/bin/google-chrome'), headless: true });
  const page = await browser.newPage();
  await page.addScriptTag({ path: path.join(ROOT, 'pipeline/audio/vendor/lame.min.js') });
  const orig = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/audio/index.json'), 'utf8')).sounds;
  for (const tier of Object.keys(AUDIO_TIERS)) { blobs[tier] = {}; index[tier] = {}; }
  for (const [id, file, , , maxSec, , opt = {}] of SOUNDS) {
    const src = path.join(UNITY, 'Assets/SFX', file);
    const o = orig.find((s) => s.id === id);
    if (!fs.existsSync(src) || !o) continue;
    for (const [tier, t] of Object.entries(AUDIO_TIERS)) {
      const kbps = opt.loop ? t.bgm : t.sfx;
      if (t.sr === o.sampleRate && kbps >= o.bitrate) continue; // same as the original
      const r = await page.evaluate(processInPage, { b64: fs.readFileSync(src).toString('base64'), maxSec, kbps, loop: !!opt.loop, sr: t.sr });
      const bytes = Buffer.from(r.b64, 'base64').length;
      if (bytes < o.bytes) { blobs[tier][id] = r.b64; index[tier][id] = { bytes, orig: o.bytes, sampleRate: t.sr, kbps, duration: +(r.samples / t.sr).toFixed(4), decodedDuration: +r.decodedDuration.toFixed(4) }; }
    }
    console.log(id.padEnd(14), o.bytes, '->', Object.keys(AUDIO_TIERS).map((k) => (index[k][id] ? `${k} ${index[k][id].bytes}B` : `${k} =`)).join('  '));
  }
  await browser.close();
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const prev = fs.existsSync(path.join(OUT, 'tiers.json')) ? JSON.parse(zlib.inflateSync(Buffer.from(JSON.parse(fs.readFileSync(path.join(OUT, 'tiers.json'), 'utf8')).z, 'base64')).toString('utf8')) : null;
  const prevIndex = fs.existsSync(path.join(OUT, 'index.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'index.json'), 'utf8')) : null;
  const blobs = { models: {}, textures: {}, audio: {} };
  const index = { schema: 'thomoc.opt/1', generator: 'pipeline/assets/build_opt_tiers.mjs', modelLevels: MODEL_LEVELS, texTiers: TEX_TIERS, audioTiers: AUDIO_TIERS, models: {}, textures: {}, audio: {} };
  await models(blobs.models, index.models);
  await textures(blobs.textures, index.textures);
  if (process.argv.includes('--no-audio') && prev) { blobs.audio = prev.audio; index.audio = prevIndex.audio; } else await audio(blobs.audio, index.audio);
  const json = JSON.stringify(blobs);
  const z = zlib.deflateSync(Buffer.from(json, 'utf8'), { level: 9 }).toString('base64');
  fs.writeFileSync(path.join(OUT, 'tiers.json'), JSON.stringify({ schema: 'thomoc.opt/1', z }));
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1) + '\n');
  console.log(`data/opt/tiers.json ${fs.statSync(path.join(OUT, 'tiers.json')).size} B (raw json ${json.length} B)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
