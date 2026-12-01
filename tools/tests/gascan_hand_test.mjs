// @browser
// Gas_Can follows the fuel attendant's right hand (Wrist_R) while refueling and is hidden otherwise.
// Every sampled refuel frame on every gate that refuels: |can world - hand world| < 0.3 m, can visible, parent = hand bone;
// not refueling -> can hidden. Shots (zoomed on the worker): data/_shots/gascan_<gate>.png.   node tools/lane.mjs -- node tools/tests/gascan_hand_test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launchBrowser, openPage } from '../browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = path.join(ROOT, 'data', '_shots');
fs.mkdirSync(SHOTS, { recursive: true });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-gascan-'));
execFileSync('node', [path.join(ROOT, 'build/export-cli.mjs'), process.argv[2] || path.join(ROOT, 'data/templates/thomoc_map1.project.json'), '--network', 'generic', '-o', dir], { stdio: 'pipe' });
const html = fs.readdirSync(dir).find((f) => f.endsWith('.html'));
const browser = await launchBrowser();
let res, shots = [];
try {
  const { page, errors } = await openPage(browser, path.join(dir, html), { width: 390, height: 844, isMobile: true });
  await page.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running', null, { timeout: 60000 });
  // all 4 gates (and slots) open from the start so every gate's worker refuels
  await page.evaluate(() => {
    const g = window.__PLAYABLE__.game, l = JSON.parse(JSON.stringify(g.level));
    const open = (o) => { for (const k in o) { if (/^(gate|slot)UnlockedByDefault$/.test(k)) o[k] = o[k].map(() => true); else if (o[k] && typeof o[k] === 'object') open(o[k]); } };
    open(l); g.controls.setLevel ? g.controls.setLevel(l) : g.setLevel(l); g.pause(); g.controls.autoplay(true);
  });
  // sample every 0.06 s of sim for up to 150 s
  res = await page.evaluate(() => {
    const g = window.__PLAYABLE__.game, v = g.view, out = { gates: {}, shotsAt: [], frames: 0, hiddenBad: 0, worst: 0 };
    for (let i = 0; i < 2500; i++) {
      g.controls.step(0.06);
      const s = g.sim.snapshot(), d = v.debugCans();
      s.gates.forEach((x, k) => {
        const c = d[k]; if (!c || !c.can || !c.hand || !x.worker) return;
        if (!x.worker.hose) { if (c.can.visible && c.can.parent === c.hand) out.hiddenBad++; return; }
        c.can.updateWorldMatrix(true, false); c.hand.updateWorldMatrix(true, false);
        const V = c.can.position.constructor, dist = c.can.getWorldPosition(new V()).distanceTo(c.hand.getWorldPosition(new V()));
        const G = out.gates[k] || (out.gates[k] = { frames: 0, worst: 0, notVisible: 0, notChild: 0 });
        G.frames++; out.frames++; G.worst = Math.max(G.worst, dist); out.worst = Math.max(out.worst, dist);
        if (!c.can.visible) G.notVisible++;
        if (c.can.parent !== c.hand) G.notChild++;
        if (out.shotsAt.length < 2 && !out.shotsAt.includes(k) && G.frames === 8) out.shotsAt.push(k);
      });
      if (Object.keys(out.gates).length >= 4 && Object.values(out.gates).every((G) => G.frames >= 30)) break;
    }
    return out;
  });
  // shots: re-sim deterministically to the refuel moment of the two gates
  for (const k of res.shotsAt) {
    const png = await page.evaluate((gate) => {
      const g = window.__PLAYABLE__.game, v = g.view; g.controls.seek(0); g.controls.autoplay(true);
      for (let i = 0; i < 2500; i++) { g.controls.step(0.06); const x = g.sim.snapshot().gates[gate]; if (x.worker && x.worker.hose) break; }
      g.controls.step(0.5);
      const cam = v.camera, saved = [cam.position.clone(), cam.top, cam.bottom, cam.left, cam.right], c = v.debugCans()[gate];
      const V = cam.position.constructor, w = c.hand.getWorldPosition(new V()), fwd = new V(0, 0, -1).applyQuaternion(cam.quaternion);
      cam.position.copy(w).addScaledVector(fwd, -200);
      cam.top = 4; cam.bottom = -4; cam.right = 4 * 390 / 844; cam.left = -cam.right; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      v.update(g.sim.snapshot(), g.sim.t, 0.0001, []);
      const url = v.screenshot();
      cam.position.copy(saved[0]); [cam.top, cam.bottom, cam.left, cam.right] = saved.slice(1); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      return url;
    }, k);
    const f = path.join(SHOTS, `gascan_gate${k}.png`);
    fs.writeFileSync(f, Buffer.from(png.split(',')[1], 'base64')); shots.push(f);
  }
  res.errors = errors.length;
} finally { await browser.close(); }
const gates = Object.keys(res.gates);
const checks = [
  [`refuel seen on >= 2 gates (${gates.join(',')})`, gates.length >= 2],
  [`can within 0.3 m of the hand on every refuel frame (${res.frames} frames, worst ${res.worst.toFixed(3)} m)`, res.frames > 0 && res.worst < 0.3],
  ['can visible + parented to the hand bone on all refuel frames', gates.every((k) => !res.gates[k].notVisible && !res.gates[k].notChild)],
  [`can hidden when not refueling (${res.hiddenBad} bad)`, res.hiddenBad === 0],
  [`shots ${shots.length}`, shots.length >= 2],
  ['no console errors', !res.errors],
];
for (const [n, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}`);
console.log(JSON.stringify(res.gates));
process.exit(checks.every((c) => c[1]) ? 0 : 1);
