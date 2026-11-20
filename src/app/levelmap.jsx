// Top-down SVG map of a level (Unity x right, z up): routes, trees, machines, truck slots. Used as the thumbnail of
// templates and projects (no WebGL, instant, offline).
const routeColor = (name) => (/Truck|Park|Spawn|Exit/i.test(name) ? '#5aa9ff' : /Forklift|Machine/i.test(name) ? '#ffb41f' : /Tree|Logg/i.test(name) ? '#38e58f' : '#7f8dab');

export function LevelMap({ level, class: cls = '', accent }) {
  if (!level) return <div class={'lmap ' + cls} />;
  const pts = [];
  const routes = (level.routes || []).filter((r) => r.points && r.points.length > 1);
  for (const r of routes) for (const p of r.points) pts.push(p.pos);
  for (const tr of level.trees || []) pts.push(tr.pos);
  for (const s of level.truckSlots || []) pts.push(s.pos);
  if (!pts.length) return <div class={'lmap ' + cls} />;
  let x0 = Infinity; let x1 = -Infinity; let z0 = Infinity; let z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); }
  const pad = 8;
  const w = x1 - x0 + pad * 2;
  const h = z1 - z0 + pad * 2;
  const X = (x) => x - x0 + pad;
  const Y = (z) => z1 - z + pad;
  const sw = Math.max(w, h) / 120;
  return (
    <svg class={'lmap ' + cls} viewBox={`0 0 ${w.toFixed(1)} ${h.toFixed(1)}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <pattern id="lmg" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" stroke="#1c2434" stroke-width={sw * 0.5} /></pattern>
      </defs>
      <rect x="0" y="0" width={w} height={h} fill="url(#lmg)" />
      {routes.map((r) => (
        <polyline key={r.id} fill="none" stroke={routeColor(r.name)} stroke-width={sw * 1.6} stroke-linecap="round" stroke-linejoin="round" opacity=".85"
          points={r.points.map((p) => `${X(p.pos[0]).toFixed(1)},${Y(p.pos[2]).toFixed(1)}`).join(' ')} />
      ))}
      {(level.truckSlots || []).map((s) => <rect key={s.id} x={X(s.pos[0]) - sw * 4} y={Y(s.pos[2]) - sw * 2.5} width={sw * 8} height={sw * 5} rx={sw} fill="#16304f" stroke="#5aa9ff" stroke-width={sw * 0.8} />)}
      {(level.machines || []).map((m) => { const p = m.forkliftUnloadPoint || m.pos; return <rect key={m.id} x={X(p[0]) - sw * 4} y={Y(p[2]) - sw * 4} width={sw * 8} height={sw * 8} rx={sw * 1.5} fill="#3a2a0a" stroke={accent || '#ffb41f'} stroke-width={sw} />; })}
      {(level.trees || []).map((tr) => <circle key={tr.id} cx={X(tr.pos[0])} cy={Y(tr.pos[2])} r={sw * 3.2} fill="#173d27" stroke="#38e58f" stroke-width={sw * 0.9} />)}
    </svg>
  );
}
