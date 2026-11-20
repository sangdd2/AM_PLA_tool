// Builds data/level_default.json (Pass 2) from data/scene.json, data/scene_renderers.json,
// data/models/index.json and Assets/Resource/PAPlayableConfig.asset. Run extract_scene.mjs first.
// Usage: node pipeline/scene/build_level.mjs   (env UNITY_ROOT, default C:/prj/LumberCity_Tool)
// Read-only on UNITY_ROOT. Units: metres, Unity world space; runtime maps three.z = -unity.z.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDocs } from './unity_yaml.mjs';

const TOOL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const UNITY_ROOT = process.env.UNITY_ROOT || 'C:/prj/LumberCity_Tool';
const DATA = path.join(TOOL, 'data');
const REF_W = 886, REF_H = 1920; // Canvas m_ReferenceResolution (portrait)

const scene = JSON.parse(fs.readFileSync(path.join(DATA, 'scene.json'), 'utf8'));
const rend = JSON.parse(fs.readFileSync(path.join(DATA, 'scene_renderers.json'), 'utf8'));
const models = JSON.parse(fs.readFileSync(path.join(DATA, 'models', 'index.json'), 'utf8')).models;

const goById = new Map(scene.gameObjects.map((g) => [g.id, g]));
const routeById = new Map(scene.routes.map((r) => [r.id, r]));
const byScript = (name) => scene.gameObjects.flatMap((g) => g.components.filter((c) => c.script === name).map((c) => ({ go: g, f: c.fields })));
const one = (name) => { const xs = byScript(name); if (xs.length !== 1) throw new Error(`${name}: expected 1, got ${xs.length}`); return xs[0]; };
const goOf = (ref) => (ref && ref.go ? goById.get(ref.go) : null);
const pathOf = (ref) => (goOf(ref) ? goOf(ref).path : null);
const posOf = (ref) => (goOf(ref) ? goOf(ref).pos : null);
const rotOf = (ref) => (goOf(ref) ? goOf(ref).rot : null);
const routeOf = (go, script, field) => {
  const r = scene.routes.find((x) => x.owner.go === go.id && x.script === script && x.field === field);
  return r ? { id: r.id, name: r.name, holes: r.holes || 0, lengthM: r.lengthM } : null;
};
const modelByPath = new Map(models.map((m) => [m.unity, m.id]));
modelByPath.set('Assets/3D/Assets_Map.fbx', 'tree_props_a'); // notes say identical by md5 to Assets/_Game/Art/Mesh/Assets_Map.fbx
const modelFor = (p) => modelByPath.get(p) || null;

// ---- playable config (Assets/Resource/PAPlayableConfig.asset) ----
const cfgDoc = readDocs(path.join(UNITY_ROOT, 'Assets/Resource/PAPlayableConfig.asset')).find((d) => d.classId === 114);
const config = {};
for (const [k, v] of Object.entries(cfgDoc.body)) if (!k.startsWith('m_')) config[k] = v;

// ---- canvas scaler: UnityEngine.UI.CanvasScaler doc in the scene (fileID 108852997 on the root Canvas) ----
const scalerDoc = readDocs(path.join(UNITY_ROOT, scene.source)).find((d) => d.id === '108852997');
if (!scalerDoc || scalerDoc.body.m_UiScaleMode === undefined) throw new Error('root Canvas CanvasScaler doc not found');
const scaler = { uiScaleMode: scalerDoc.body.m_UiScaleMode, referenceResolution: [scalerDoc.body.m_ReferenceResolution.x, scalerDoc.body.m_ReferenceResolution.y],
  matchWidthOrHeight: scalerDoc.body.m_MatchWidthOrHeight, screenMatchMode: scalerDoc.body.m_ScreenMatchMode };
if (scaler.referenceResolution[0] !== REF_W || scaler.referenceResolution[1] !== REF_H) throw new Error('reference resolution changed; update REF_W/REF_H');

// ---- camera / playable scripts ----
const intro = one('PAIntroCamera'), outro = one('PAOutroCamera'), drag = one('PACameraDragController'), cam = one('PAIntroCamera');
const mainCam = scene.gameObjects.find((g) => g.path === 'Main Camera');
const camComp = mainCam.components.find((c) => c.type === 'Camera').fields;

// ---- renderers grouped by owning entity root ----
const rendByEntity = new Map();
for (const r of rend.renderers) {
  if (!r.entity) continue;
  if (!rendByEntity.has(r.entity)) rendByEntity.set(r.entity, []);
  rendByEntity.get(r.entity).push({
    id: r.id, path: r.path, model: modelFor(r.mesh && r.mesh.path), mesh: r.mesh && r.mesh.path, local: r.entityLocal,
    materials: r.materials.map((m) => ({ name: m.name, path: m.path })),
  });
}
const entityRenderers = (id) => rendByEntity.get(id) || [];

// ---- trees, log source, logger, forklifts, machines, truck slots, truck manager ----
const trees = byScript('PATreeController').map(({ go, f }) => ({
  id: go.id, name: go.path, pos: go.pos, rot: go.rot,
  logsPerTree: f.logsPerTree, fallDuration: f.fallDuration, regrowDuration: f.regrowDuration,
  standPoint: posOf(f.standPoint), route: { toTree: routeOf(go, 'PATreeController', 'routeToTree'), fromTreeToSource: routeOf(go, 'PATreeController', 'routeFromTreeToSource') },
  renderers: entityRenderers(go.id),
})).sort((a, b) => a.name.localeCompare(b.name));

const ls = one('PALoggingSourceController');
const logSource = {
  id: ls.go.id, name: ls.go.path, pos: ls.go.pos,
  trees: ls.f.trees.map((t) => pathOf(t)),
  sourceStorage: pathOf(ls.f.sourceStorage),
  loggerOriginPoint: posOf(ls.f.loggerOriginPoint), loggerDeliveryPoint: posOf(ls.f.loggerDeliveryPoint),
  forkliftServicePoint: posOf(ls.f.forkliftServicePoint),
  forkliftWaitingRoute: routeOf(ls.go, 'PALoggingSourceController', 'forkliftWaitingPoints'),
};

const lg = byScript('PALoggerController').find((x) => x.f.loggerId === 1) || one('PALoggerController'); // Map_3 has a 2nd logger (loggerId 2, docs/MAP3_LOGGERS_DATA.md): logger 1 stays the level.logger
const loggerMover = scene.gameObjects.find((g) => g.id === lg.go.id).components.find((c) => c.script === 'PAWaypointMover').fields;
const logger = {
  id: lg.go.id, name: lg.go.path, pos: lg.go.pos, loggerId: lg.f.loggerId,
  moveSpeed: loggerMover.moveSpeed, turnSpeed: loggerMover.turnSpeed, carryCapacityVisuals: lg.f.carriedLogVisuals.length,
  renderers: entityRenderers(lg.go.id),
};

const forklifts = byScript('PAForkliftController').map(({ go, f }) => {
  const mover = go.components.find((c) => c.script === 'PAWaypointMover').fields;
  return {
    id: go.id, name: go.path, pos: go.pos, rot: go.rot, forkliftId: f.forkliftId, unlockedByDefault: f.unlockedByDefault,
    moveSpeed: mover.moveSpeed, turnSpeed: mover.turnSpeed, homePoint: posOf(f.homePoint),
    routeToSource: routeOf(go, 'PAForkliftController', 'routeToSource'),
    renderers: entityRenderers(go.id),
  };
});
const fm = one('PAForkliftManager');
const forkliftGroup = { id: fm.go.id, name: fm.go.path, forklifts: forklifts.map((x) => x.name), loggingSource: pathOf(fm.f.loggingSource) };

const machines = byScript('PASawmillMachine').map(({ go, f }) => ({
  id: go.id, name: go.path, pos: go.pos, machineIndex: f.machineIndex, unlockedByDefault: f.unlockedByDefault,
  unlockCost: f.unlockCost, outputStorageCapacity: f.outputStorageCapacity, outputPerInputLog: f.outputPerInputLog,
  alwaysWorking: f.alwayWorking, inputStorage: pathOf(f.inputStorage), forkliftUnloadPoint: posOf(f.forkliftUnloadPoint),
  routes: {
    fromSourceToMachine: routeOf(go, 'PASawmillMachine', 'routeFromSourceToMachine'),
    returnFromMachineToSource: routeOf(go, 'PASawmillMachine', 'routeReturnFromMachineToSource'),
    toExit: routeOf(go, 'PASawmillMachine', 'routeToExit'),
  },
  unlockButton: pathOf(f.unlockButton), showUnlockButton: pathOf(f.showUnlockButton),
  renderers: entityRenderers(go.id),
}));

const truckSlots = byScript('PATruckParkingSlot').map(({ go, f }) => ({
  id: go.id, name: go.path, pos: go.pos, rot: go.rot, slotIndex: f.slotIndex, unlockedByDefault: f.unlockedByDefault,
  unlockCost: f.unlockCost, lockedVisual: pathOf(f.lockedVisual), unlockedVisual: pathOf(f.unlockedVisual),
  routes: {
    toMachine1: routeOf(go, 'PATruckParkingSlot', 'routeToMachine1'),
    toMachine2: routeOf(go, 'PATruckParkingSlot', 'routeToMachine2'),
    toMachine3: routeOf(go, 'PATruckParkingSlot', 'routeToMachine3'),
  },
  unlockButton: pathOf(f.unlockSlotButton), showUnlockButton: pathOf(f.showUnlockButton),
  renderers: entityRenderers(go.id),
})).sort((a, b) => a.name.localeCompare(b.name));

const tm = one('PATruckManager');
const truckManager = {
  id: tm.go.id, name: tm.go.path, pos: tm.go.pos,
  truckPrefabs: tm.f.truckPrefabs.map((p) => (p && p.asset) || null),
  initialPoolSize: tm.f.initialPoolSize, spawnPoint: posOf(tm.f.spawnPoint), finalExitPoint: posOf(tm.f.finalExitPoint),
  slotOrder: tm.f.parkingSlots.map((s) => pathOf(s)),
  routes: {
    spawnToSlot1: routeOf(tm.go, 'PATruckManager', 'routeFromSpawnToSlot1'),
    spawnToSlot2: routeOf(tm.go, 'PATruckManager', 'routeFromSpawnToSlot2'),
    spawnToSlot3: routeOf(tm.go, 'PATruckManager', 'routeFromSpawnToSlot3'),
    spawnToFinalExit: routeOf(tm.go, 'PATruckManager', 'routeFromSpawnToFinalExit'),
  },
};
const truck = one('PATruckController');
const trucks = { controllerGo: truck.go.path, controllerPos: truck.go.pos, controllerRot: truck.go.rot, truckId: truck.f.truckId,
  requiredCargoCount: truck.f.requiredCargoCount, collectAll: truck.f.collectAll, reverseCurveStrength: truck.f.reverseCurveStrength,
  serviceAlignmentSpeed: truck.f.serviceAlignmentSpeed, renderers: entityRenderers(truck.go.id) };

// storage stacks (PAWoodStorage): each stack visual is itself an entity root with a log renderer
const storage = byScript('PAWoodStorage').map(({ go, f }) => ({
  id: go.id, name: go.path, active: go.active, pos: go.pos, capacity: f.capacity, currentCount: f.currentCount,
  stackVisuals: f.stackVisualObjects.map((v) => { const g = goOf(v); return g ? { id: g.id, pos: g.pos, rot: g.rot, scale: g.scale, renderers: entityRenderers(g.id) } : null; }).filter(Boolean),
}));

// fbx-internal sub-meshes (no transform in YAML): grouped by owning model, placement not resolved here
const fbxInternalModels = {};
for (const r of rend.fbxInternalRenderers) {
  const k = r.owner || '(unknown)';
  fbxInternalModels[k] = fbxInternalModels[k] || { model: modelFor(k), count: 0, materials: {} };
  fbxInternalModels[k].count++;
  for (const m of r.materials) if (m) fbxInternalModels[k].materials[m.name] = (fbxInternalModels[k].materials[m.name] || 0) + 1;
}

// ---- unlock buttons: every presenter, with the cost of the object it unlocks ----
const upg = one('PAUpgradeController');
const unlockButtons = [
  ...truckSlots.filter((x) => x.unlockButton).map((x) => ({ owner: x.name, kind: 'truckSlot', unlockCost: x.unlockCost, unlockButton: x.unlockButton, showUnlockButton: x.showUnlockButton })),
  ...machines.filter((x) => x.unlockButton).map((x) => ({ owner: x.name, kind: 'sawmillMachine', unlockCost: x.unlockCost, unlockButton: x.unlockButton, showUnlockButton: x.showUnlockButton })),
  // second forklift cost is config.secondForkliftCost, not stored on the scene object
  { owner: upg.go.path, kind: 'forklift2', unlockCost: config.secondForkliftCost, unlockButton: pathOf(upg.f.unlockButton), showUnlockButton: pathOf(upg.f.showUnlockButton) },
];

// ---- HUD / endcard (Canvas root, reference 886x1920, normalized anchor centre) ----
const canvasRoot = scene.gameObjects.find((g) => g.path === 'Canvas');
const hud = scene.gameObjects.filter((g) => g.path.startsWith('Canvas/') && g.rect).map((g) => ({
  path: g.path, active: g.active,
  anchorMin: g.rect.anchorMin, anchorMax: g.rect.anchorMax, anchoredPosition: g.rect.anchoredPosition, sizeDelta: g.rect.sizeDelta, pivot: g.rect.pivot,
  normalizedCenter: [g.rect.anchorMin[0] + g.rect.anchoredPosition[0] / REF_W, g.rect.anchorMin[1] + g.rect.anchoredPosition[1] / REF_H],
}));
const outroEnd = { endCard: pathOf(outro.f.endCard), endCardReal: pathOf(outro.f.endCard_real), hideDuringOutro: outro.f.hideDuringOutro.map((x) => pathOf(x)) };

// ---- tutorial ----
const tut = one('PATutorialStep');
const tutorial = { go: tut.go.path, waitForIntro: tut.f.waitForIntro, hand: pathOf(tut.f.hand), handCanvasOffset: tut.f.handCanvasOffset,
  freeUnlockTarget: pathOf(tut.f.freeUnlockTarget), targetTruck: pathOf(tut.f.targetTruck), introCamera: pathOf(tut.f.introCamera) };

const level = {
  schemaVersion: 1,
  generator: 'pipeline/scene/build_level.mjs',
  sources: { scene: scene.source, config: 'Assets/Resource/PAPlayableConfig.asset', sceneJson: 'data/scene.json', renderersJson: 'data/scene_renderers.json', models: 'data/models/index.json' },
  units: { length: 'metres', angle: 'degrees, Unity euler order R = Ry * Rx * Rz', space: 'Unity left-handed world; runtime maps three.z = -unity.z', normalized: 'HUD anchors in [0,1] of the reference canvas' },
  map: { worldBoundsOfRendererPivots: scene.worldBoundsOfVisibleRenderers },
  view: {
    reference: { width: REF_W, height: REF_H, scaler, authoredOrientation: 'portrait', landscape: null, note: 'No landscape layout in the scene or playable scripts' },
    camera: {
      gameplay: { pos: mainCam.pos, rot: mainCam.rot, projection: camComp['orthographic'] ? 'orthographic' : 'perspective', orthographicSize: camComp['orthographic size'], fovDeg: camComp['field of view'], nearClip: camComp['near clip plane'], farClip: camComp['far clip plane'] },
      intro: { startPoint: posOf(cam.f.introStartPoint), gameplayPoint: posOf(cam.f.gameplayPoint), followTarget: pathOf(cam.f.followTarget), introTime: cam.f.introTime, moveBackTime: cam.f.moveBackTime, orthographicSize: cam.f.introOrthographicSize, fovDeg: cam.f.introFOV },
      outro: { point: posOf(outro.f.outroPoint), moveDuration: outro.f.moveDuration, holdDuration: outro.f.holdDuration, orthographicSize: outro.f.outroOrthographicSize, fovDeg: outro.f.outroFOV },
      drag: { minX: drag.f.minX, maxX: drag.f.maxX, dragDistancePerScreen: drag.f.dragDistancePerScreen, invertDrag: !!drag.f.invertDrag, dragThreshold: drag.f.dragThreshold },
    },
    hud, outroEnd, tutorial,
  },
  config,
  trees, logSource, logger, forkliftGroup, forklifts, machines, truckSlots, truckManager, trucks, storage,
  unlockButtons,
  routes: scene.routes.map((r) => ({ id: r.id, name: r.name, holes: r.holes || 0, pointCount: r.pointCount, lengthM: r.lengthM, points: r.points.map((p) => ({ name: p.name, pos: p.pos })) })),
  fbxInternalModels,
  gaps: [
    'FBX-internal sub-meshes (fbxInternalModels) have no transform in YAML; place their model at the owning instance root.',
    'Routes with holes (PATruckParkingSlot.routeToMachine1 on Park and Park (1)/(2); PATruckManager.routeFromSpawnToSlot1/2/FinalExit) skip null entries; the runtime must decide how to treat them.',
    'PATreeController.logsPerTree (scene) = 4 but PAPlayableConfig.logsPerTree = 6; not resolved which one the runtime uses.',
    'PAWaypointMover.moveSpeed (scene) = 5 vs config forkliftMoveSpeed 12 / loggerMoveSpeed 6 / truckMoveSpeed 20; scene values kept as-is.',
    'PAForkliftController.routeToSource has 1 point (length 0) on both forklifts.',
    'No portrait/landscape switch besides the canvas reference (886x1920 portrait).',
  ],
};

fs.mkdirSync(DATA, { recursive: true });
fs.writeFileSync(path.join(DATA, 'level_default.json'), JSON.stringify(level, null, 1) + '\n');
console.log(JSON.stringify({ trees: trees.length, machines: machines.length, truckSlots: truckSlots.length, forklifts: forklifts.length, storage: storage.length, stackVisuals: storage.reduce((a, s) => a + s.stackVisuals.length, 0), unlockButtons: unlockButtons.length, hud: hud.length, routes: level.routes.length, fbxInternalGroups: Object.keys(fbxInternalModels).length }));
