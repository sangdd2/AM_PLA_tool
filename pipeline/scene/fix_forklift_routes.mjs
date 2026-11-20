#!/usr/bin/env node
// Forklift "house -> log stack" route (PAForkliftController.routeToSource) as a proper 3-point editable route:
//   [House = forklift.homePoint, ...the original stub point(s), LogStack = logSource.forkliftServicePoint].
// The sim already drove pos -> stub -> service point (forkliftToQueue: route knots + terminal), so the driven path is unchanged
// except that it passes the home point (<= ~1.5 m from the spawn pos) first. Also completes a user-tuned 2-point route that lacks the house (prepends it) or the log stack (appends it); existing knots are kept. Idempotent. Usage: node pipeline/scene/fix_forklift_routes.mjs [--check]
// Fixes data/level_studio_default.json (Map_1) and data/maps/map2/map2.user_default.json (then re-runs map2_user_default.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FILES = ['data/level_studio_default.json', 'data/maps/map2/map2.user_default.json'];
const d2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

// level -> number of routes changed
export function fixForkliftRoutes(L) {
  const svc = L.logSource?.forkliftServicePoint;
  let n = 0;
  for (const f of L.forklifts || []) {
    const r = (L.routes || []).find((x) => x.id === f.routeToSource?.id);
    if (!r || !f.homePoint || !svc || r.handles?.length) continue;
    const cur = r.points || [];
    const head = cur.length > 0 && d2(cur[0].pos, f.homePoint) <= 2;
    const tail = cur.length > 0 && !(cur.length === 1 && head) && d2(cur.at(-1).pos, svc) <= 2;
    // an end that already sits on its anchor but was explicitly detached (bind: free) is re-bound (the default 2 m rule)
    const rebind = (pt, on) => { if (on && pt?.bind?.kind === 'free') { delete pt.bind; return true; } return false; };
    const rb = [rebind(cur[0], head), rebind(cur.at(-1), tail)].some(Boolean);
    if (cur.length >= 2 && head && tail && !rb) continue; // already house -> ... -> log stack (user knots kept as they are)
    if (cur.length >= 2 && head && tail) { n++; continue; } // only re-bound
    const pts = [...(head ? [] : [{ name: 'House', pos: f.homePoint.slice() }]), ...cur, ...(tail ? [] : [{ name: 'LogStack', pos: svc.slice() }])];
    r.points = pts; r.pointCount = pts.length;
    r.lengthM = Math.round(pts.slice(1).reduce((s, p, i) => s + d2(p.pos, pts[i].pos), 0) * 1e4) / 1e4;
    n++;
  }
  return n;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const rel of FILES) {
    const file = path.join(ROOT, rel), raw = fs.readFileSync(file, 'utf8'), L = JSON.parse(raw);
    const n = fixForkliftRoutes(L);
    if (n) { stale++; if (!check) fs.writeFileSync(file, JSON.stringify(L, null, rel.includes('maps') ? undefined : 1) + (raw.endsWith('\n') ? '\n' : '')); }
    console.log(rel, n ? (check ? 'STALE' : `fixed ${n}`) : 'ok');
  }
  if (check && stale) process.exit(1);
  if (!check && stale) execFileSync(process.execPath, ['pipeline/scene/map2_user_default.mjs'], { cwd: ROOT, stdio: 'inherit' });
}
