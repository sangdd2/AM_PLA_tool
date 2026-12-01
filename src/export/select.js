// What an exported playable needs (CONTRACTS_V2 §6, FIDELITY R3). Pure: no fs, no DOM.
//
//   pruneEnv(env, level)            -> {env, report:{nodes, kept, dropped, droppedModels:[...]}}
//       drops Unity-inactive decor subtrees (no entity inside, no entity above, nothing the level overrides/un-hides),
//       remaps the compact graph indices, keeps only the mesh matrices / renderers still used.
//   envModelIds(env)                -> Set of model ids drawn by the (pruned) env graph
//   usedUiImages(theme, level, ids) -> sorted ids of data/ui images referenced by the resolved theme + level.ui.overrides
//   usedAudio(level, sounds)        -> sorted sound ids the runtime can play for this level (bgm only if music > 0)
//   OGG_IOS_RISK                    -> mime of sounds that older iOS Safari cannot decode

import { usedClips } from '../shared/audio.js';

export const OGG_IOS_RISK = 'audio/ogg';

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

/** Ids the level references in the scene graph (overrides, un-hidden nodes, parents of added nodes). */
function levelNodeRefs(level) {
  const keep = new Set();
  const ov = (level && level.sceneOverrides) || {};
  for (const [id, o] of Object.entries(ov)) if (isObj(o)) keep.add(id);
  for (const a of (level && level.addedNodes) || []) if (a && a.parentId) keep.add(a.parentId);
  // PAOutroCamera lists: the outro un-hides these (Unity-inactive) nodes, so their subtree must reach the export
  const co = level && level.layout && level.layout.camera && level.layout.camera.outro;
  for (const l of [co && co.hideOnReveal, co && co.showOnReveal]) for (const x of Array.isArray(l) ? l : [l]) if (x && typeof x.node === 'string') keep.add(x.node);
  // slot / gate Lock + Done: the sim toggles them in play, so a Unity-inactive one (Map_03 starts Done hidden) must not be pruned
  const lo = (level && level.layout) || {};
  for (const x of [...(lo.slots || []), ...(lo.gates || [])]) for (const id of [x.lockedVisual, x.unlockedVisual]) if (typeof id === 'string') keep.add(id);
  return keep;
}

export function pruneEnv(env, level) {
  const g = env && env.graph;
  if (!g || !g.compact || !Array.isArray(g.nodes)) return { env, report: { nodes: 0, kept: 0, dropped: 0, droppedModels: [] } };
  const N = g.nodes;
  const refs = levelNodeRefs(level);
  const kids = N.map(() => []);
  N.forEach((n, i) => { if (n.p >= 0) kids[n.p].push(i); });
  // protected subtree: an entity or a level-referenced node somewhere inside
  const prot = new Array(N.length).fill(false);
  const visit = (i) => {
    let r = !!N[i].e || refs.has(N[i].i);
    for (const k of kids[i]) r = visit(k) || r;
    prot[i] = r;
    return r;
  };
  N.forEach((n, i) => { if (!(n.p >= 0)) visit(i); });
  const drop = new Array(N.length).fill(false);
  const mark = (i) => { drop[i] = true; for (const k of kids[i]) mark(k); };
  // graph order is parents first
  N.forEach((n, i) => {
    if (drop[i]) return;
    let underEntity = false;
    for (let p = n.p; p >= 0; p = N[p].p) if (N[p].e) { underEntity = true; break; }
    if (n.a === 0 && !prot[i] && !underEntity) mark(i);
  });
  const remap = new Map();
  const nodes = [];
  N.forEach((n, i) => { if (!drop[i]) { remap.set(i, nodes.length); nodes.push(n); } });
  const rendererOf = (n) => (n.r !== undefined ? g.renderers[n.r] : n.m ? `${n.m}|${n.k || ''}` : null);
  const usedR = [...new Set(nodes.filter((n) => n.r !== undefined).map((n) => n.r))].sort((a, b) => a - b);
  const rMap = new Map(usedR.map((r, j) => [r, j]));
  const out = nodes.map((n) => {
    const c = { ...n };
    if (n.p >= 0) c.p = remap.get(n.p);
    if (n.r !== undefined) c.r = rMap.get(n.r);
    return c;
  });
  const renderers = usedR.map((r) => g.renderers[r]);
  const usedKeys = new Set(nodes.map(rendererOf).filter(Boolean));
  const meshMatrices = {};
  for (const [k, v] of Object.entries(g.meshMatrices || {})) if (usedKeys.has(k)) meshMatrices[k] = v;
  const before = modelsOfNodes(N, g);
  const after = modelsOfNodes(nodes, g);
  const graph = { ...g, renderers, nodes: out, meshMatrices };
  return {
    env: { ...env, graph },
    report: { nodes: N.length, kept: nodes.length, dropped: N.length - nodes.length, droppedModels: [...before].filter((m) => !after.has(m)).sort() },
  };
}

function modelsOfNodes(nodes, g) {
  const s = new Set();
  for (const n of nodes) {
    const m = n.r !== undefined ? String(g.renderers[n.r]).split('|')[0] : n.m || null;
    if (m && m !== 'sprite' && !m.startsWith('builtin:')) s.add(m);
  }
  return s;
}

/** Model ids drawn by an env (compact or full graph); falls back to every `model` key. */
export function envModelIds(env) {
  const g = env && env.graph;
  if (g && g.compact && Array.isArray(g.nodes)) return modelsOfNodes(g.nodes, g);
  const s = new Set();
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (isObj(v)) for (const [k, x] of Object.entries(v)) { if ((k === 'model' || k === 'modelId') && typeof x === 'string' && x && x !== 'sprite' && !x.startsWith('builtin:')) s.add(x); else walk(x); }
  };
  walk(env);
  return s;
}

/** data/ui image ids referenced anywhere (string values) in the theme and level.ui.overrides. */
export function usedUiImages(theme, level, knownIds) {
  const known = new Set(knownIds || []);
  const out = new Set();
  const walk = (v) => {
    if (typeof v === 'string') { if (known.has(v)) out.add(v); }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (isObj(v)) Object.values(v).forEach(walk);
  };
  walk(theme);
  walk(level && level.ui && level.ui.overrides);
  walk(level && level.ui && level.ui.overridesBy);
  walk(level && level.ui && level.ui.river); // UI-R13: images picked for river HUD elements / pads ship with the ad (no ui.river = sawmill unchanged)
  return [...out].sort();
}

// AUDIO (docs/AUDIO.md §5): clips the runtime can play for this level = enabled events with a clip + the bgm clip
// (src/shared/audio.js usedClips: master/sfx/music buses > 0). `sounds` filters to what the library has.
export function usedAudio(level, sounds = null) {
  const ids = usedClips(level).all;
  return sounds ? ids.filter((id) => sounds[id]) : ids;
}
