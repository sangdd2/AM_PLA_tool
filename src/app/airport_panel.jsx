// 'Sân bay' tab of the Scene dock (SHELL): the airport anchors of level.layout (parking slots, gates with their fuel
// station / idle point, exit). Numbers in Unity metres; each field edit = one undo step (key-coalesced while typing).
// The 3D overlay of the same data is drawn by the viewport (src/games/airport/world.js layoutOverlay).
import { M } from './store.js';
import { useStore } from './ui.jsx';
import { getLang } from './i18n.js';

const L = (vi, en) => (getLang() === 'en' ? en : vi);
const r2 = (v) => Math.round(v * 100) / 100;

function setLayout(path, value, key) {
  M.commit(L('Sửa sân bay', 'Edit airport'), (l) => {
    let o = l.layout;
    for (let i = 0; i < path.length - 1; i++) o = o[path[i]];
    o[path[path.length - 1]] = value;
  }, { key: 'airport:' + key, detail: path.join('.') });
}

function Vec({ label, value, path }) {
  if (!Array.isArray(value)) return null;
  return (
    <div class="sc-vec" data-airport={path.join('.')}>
      <span class="sc-vl">{label}</span>
      {[0, 1, 2].map((i) => (
        <input key={i} type="number" step="0.5" value={r2(value[i] || 0)} title={'xyz'[i]}
          onChange={(e) => { const v = value.slice(); v[i] = Number(e.currentTarget.value) || 0; setLayout(path, v, path.join('.')); }} />
      ))}
    </div>
  );
}
function Num({ label, value, path, unit }) {
  return (
    <label class="fx" data-airport={path.join('.')}><span class="fx-l">{label}</span>
      <input type="number" step="1" value={value ?? 0} onChange={(e) => setLayout(path, Number(e.currentTarget.value) || 0, path.join('.'))} />
      {unit && <em class="fx-u">{unit}</em>}
    </label>
  );
}

export function AirportPanel() {
  useStore();
  const lo = M.level && M.level.layout;
  if (!lo) return <div class="pn"><p class="pn-empty">{L('Cấp độ này không có bố cục sân bay.', 'This level has no airport layout.')}</p></div>;
  const focus = (p) => window.__vp && Array.isArray(p) && window.__vp.fit([[p[0] - 10, 0, p[2] - 10], [p[0] + 10, 0, p[2] + 10]]);
  return (
    <div class="pn" data-scene="airport">
      <p class="pn-hint">{L('Vị trí trong Unity (mét). Đường xanh = đường vào, cam = đường phục vụ.', 'Unity positions (metres). Cyan = entry trunk, orange = service trunk.')}</p>
      {(lo.slots || []).map((s, i) => (
        <section class="pn-card" key={'s' + i} data-slot={i}>
          <strong onClick={() => focus(s.pos)} style={{ cursor: 'pointer' }}>{L('Chỗ đỗ', 'Parking slot')} {i + 1} <span class="muted small">{s.name || s.id}</span></strong>
          <Vec label={L('Vị trí', 'Position')} value={s.pos} path={['slots', i, 'pos']} />
          <Num label={L('Hướng', 'Yaw')} value={s.yaw} path={['slots', i, 'yaw']} unit="°" />
          <label class="fx" data-airport={`slots.${i}.reverseOut`} title={L('Tắt = máy bay chạy tiến ngay khi rời ô', 'Off = the plane drives forward as soon as it leaves the slot')}>
            <span class="fx-l">{L('Xe đi lùi', 'Reverse out')}</span>
            <input type="checkbox" checked={s.reverseOut !== false} onChange={(e) => setLayout(['slots', i, 'reverseOut'], e.currentTarget.checked, `slots.${i}.reverseOut`)} />
          </label>
        </section>
      ))}
      {(lo.gates || []).map((g, i) => (
        <section class="pn-card" key={'g' + i} data-gate={i}>
          <strong onClick={() => focus(g.pos)} style={{ cursor: 'pointer' }}>{L('Cổng', 'Gate')} {i + 1} <span class="muted small">{g.name || g.id}</span></strong>
          <Vec label={L('Vị trí', 'Position')} value={g.pos} path={['gates', i, 'pos']} />
          <Num label={L('Hướng', 'Yaw')} value={g.yaw} path={['gates', i, 'yaw']} unit="°" />
          <Vec label={L('Chỗ đổ xăng', 'Fuel station')} value={g.station} path={['gates', i, 'station']} />
          <Vec label={L('Chỗ chờ', 'Idle point')} value={g.idle} path={['gates', i, 'idle']} />
        </section>
      ))}
      <section class="pn-card"><strong>{L('Lối ra', 'Exit')}</strong><Vec label={L('Vị trí', 'Position')} value={lo.exit} path={['exit']} /></section>
      <button class="sh-btn" onClick={() => M.setWorkspace('gameplay')}>{L('Thông số lối chơi →', 'Gameplay values →')}</button>
    </div>
  );
}
