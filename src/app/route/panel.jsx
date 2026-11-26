// 'Đường đi' tab (Scene dock): the plane routes of Map_1 (vào chỗ đỗ, chỗ đỗ → cổng, cổng → cất cánh, đi vòng), like the reference
// studio's route editor. The viewport overlay (overlay.js) draws them and drags the waypoints; this panel lists routes and points.
import { useEffect } from 'preact/hooks';
import { M } from '../store.js';
import { useStore } from '../ui.jsx';
import { getLang } from '../i18n.js';
import { attachRouteEditor, rtState, setRt } from './overlay.js';
import { routeIds, routeLabel, routeLayout, movePoint, deletePoint, toggleCurve, setRouteSpeed, routeSpeedOf, protectedNames, resetRoutes, resetLayout, GROUP_LABEL, ROUTE_GROUPS } from '../../games/airport/routes.js';
import { AIRPORT_LAYOUT } from '../../games/airport/level.js';
import { mapLayout } from '../../shared/maps.js';

const L = (vi, en) => (getLang() === 'en' ? en : vi);
const r2 = (v) => Math.round(v * 100) / 100;
const gl = (g) => L(GROUP_LABEL[g], { trunk: 'Main roads (trunks)', toSlot: 'Enter parking', slotToGate: 'Parking → gate', gateToExit: 'Gate → take-off', bypass: 'Bypass (no free slot)' }[g]);

export function RoutePanel() {
  useStore();
  useEffect(() => {
    let detach = null, timer = 0;
    const go = () => { if (window.__vp) detach = attachRouteEditor(window.__vp); else timer = setTimeout(go, 200); };
    go();
    const key = (e) => {
      const tg = e.target;
      if ((e.key === 'Delete' || e.key === 'Backspace') && !(tg && /INPUT|TEXTAREA|SELECT/.test(tg.tagName)) && rtState().pt) { e.preventDefault(); del(); }
    };
    window.addEventListener('keydown', key);
    return () => { clearTimeout(timer); if (detach) detach(); window.removeEventListener('keydown', key); setRt({ add: false }); };
  }, []);
  const lo = M.level && M.level.layout;
  if (!lo || !lo.points || !lo.entryTrunkNames) return <div class="pn"><p class="pn-empty">{L('Cấp độ này không có đường đi máy bay.', 'This level has no plane routes.')}</p></div>;
  const ids = routeIds(lo), st = rtState(), cur = ids.includes(st.route) ? st.route : ids[0];
  const rl = routeLayout(lo, cur), group = cur.split(':')[0], sp = st.pt && lo.points[st.pt];
  const prot = protectedNames(lo);
  const speed = routeSpeedOf(lo, group);
  const pick = (id) => {
    setRt({ route: id, pt: null, add: false });
    const r = routeLayout(lo, id);
    if (window.__vp) window.__vp.fit(r.items.map((i) => lo.points[i.name].pos));
  };
  const edit = (label, fn, key) => M.commit(label, (l) => { fn(l.layout); }, key ? { key: 'route:' + key } : undefined);
  function del() { const n = rtState().pt; if (n && !protectedNames(M.level.layout).has(n)) { edit(L('Xóa điểm đường đi', 'Delete route point'), (lo2) => deletePoint(lo2, n)); setRt({ pt: null }); } }
  const grp = (g) => ids.filter((i) => i.startsWith(g + ':'));
  return (
    <div class="pn" data-scene="routes">
      <p class="pn-hint">{L('Chọn một đường, kéo các chấm trong khung Cảnh để đổi đường bay. Điểm dùng chung (vd. đường chính) đổi cho mọi đường đi qua nó.', 'Pick a route, then drag its dots in the Scene view. Shared points (the trunks) change every route through them.')}</p>
      <div class="seg sm" style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '6px' }}>
        <button class="sh-btn" data-route-act="undo" disabled={!M.canUndo} onClick={() => M.undo()}>{L('Hoàn tác', 'Undo')}</button>
        <button class="sh-btn" data-route-act="redo" disabled={!M.canRedo} onClick={() => M.redo()}>{L('Làm lại', 'Redo')}</button>
        <button class={'sh-btn' + (st.add ? ' on' : '')} data-route-act="add" onClick={() => setRt({ add: !st.add })}>{st.add ? L('Bấm vào đường…', 'Click the route…') : L('+ Thêm điểm', '+ Add point')}</button>
        <button class="sh-btn" data-route-act="del" disabled={!sp || prot.has(st.pt)} onClick={del}>{L('Xóa điểm', 'Delete point')}</button>
        <button class="sh-btn" data-route-act="reset" onClick={() => edit(L('Khôi phục đường gốc', 'Reset routes'), (l2) => resetRoutes(l2, mapLayout(M.mapId) || AIRPORT_LAYOUT))}>{L('Khôi phục gốc', 'Reset')}</button>
        <button class="sh-btn" data-route-act="sync" title={L('Lấy lại toàn bộ đường đi, vị trí worker, ô đỗ, cổng từ Scene gốc mới nhất (bỏ chỉnh sửa đường đi của bạn)', 'Reload routes, worker spots, slots and gates from the latest source scene (drops your route edits)')} onClick={() => { if (confirm(L('Đồng bộ lại từ Scene gốc? Các chỉnh sửa đường đi/vị trí sẽ mất.', 'Resync from the source scene? Your route/position edits will be lost.'))) edit(L('Đồng bộ từ scene', 'Sync from scene'), (l2) => resetLayout(l2, mapLayout(M.mapId) || AIRPORT_LAYOUT)); }}>{L('Đồng bộ từ Scene', 'Sync from scene')}</button>
      </div>
      {ROUTE_GROUPS.map((g) => (
        <section class="pn-card" key={g} data-route-group={g}>
          <strong>{gl(g)}</strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' }}>
            {grp(g).map((id) => <button key={id} class={'sh-btn' + (id === cur ? ' on' : '')} data-route={id} onClick={() => pick(id)}>{routeLabel(id)}</button>)}
          </div>
        </section>
      ))}
      <section class="pn-card" data-route-detail={cur}>
        <strong>{routeLabel(cur)}</strong>
        {group !== 'trunk' && (
          <label class="fx" data-route-speed={group}><span class="fx-l">{L('Tốc độ (×)', 'Speed (×)')}</span>
            <input type="number" step="0.1" min="0.1" max="5" value={speed} onChange={(e) => edit(L('Tốc độ đường bay', 'Route speed'), (l2) => setRouteSpeed(l2, group, Math.max(0.1, Math.min(5, Number(e.currentTarget.value) || 1))), 'speed:' + group)} />
            <em class="fx-u">{r2(speed * (M.level.params?.planeMoveSpeed || 30))} m/s</em>
          </label>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', margin: '6px 0' }}>
          {rl.items.map((it, k) => (
            <button key={it.name + k} class={'sh-btn' + (it.name === st.pt ? ' on' : '')} data-pt={it.name} title={it.name} onClick={() => setRt({ pt: it.name })}>
              {it.fixed ? '■' : '●'} {k + 1}
            </button>
          ))}
        </div>
        {sp ? (
          <div data-route-point={st.pt}>
            <div class="muted small">{st.pt}{prot.has(st.pt) ? L(' (điểm cố định: kéo ở tab Sân bay hoặc không xóa được)', ' (fixed point)') : ''}</div>
            <div class="sc-vec">
              <span class="sc-vl">{L('Vị trí', 'Position')}</span>
              {[0, 1, 2].map((i) => (
                <input key={i} type="number" step="0.5" value={r2(sp.pos[i])} title={'xyz'[i]} disabled={rl.items.find((x) => x.name === st.pt)?.fixed}
                  onChange={(e) => { const v = sp.pos.slice(); v[i] = Number(e.currentTarget.value) || 0; edit(L('Sửa điểm đường đi', 'Edit route point'), (l2) => movePoint(l2, st.pt, v), 'pt:' + st.pt + i); }} />
              ))}
            </div>
            {!rl.items.find((x) => x.name === st.pt)?.fixed && (
              <label class="fx-c"><input type="checkbox" checked={!!sp.curve} data-route-curve onChange={(e) => edit(L('Đổi cong/thẳng', 'Curve on/off'), (l2) => toggleCurve(l2, st.pt, e.currentTarget.checked))} /> {L('Đường cong (kéo 2 tay cầm vàng)', 'Curved (drag the 2 yellow handles)')}</label>
            )}
          </div>
        ) : <p class="muted small">{L('Chưa chọn điểm. ● kéo được, ■ là chỗ đỗ / cổng / lối ra.', 'No point selected. ● draggable, ■ slot / gate / exit.')}</p>}
      </section>
    </div>
  );
}
