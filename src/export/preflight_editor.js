// Preflight checks of the EDITOR data (docs/EDITOR.md): store links, tutorial steps, end card rules, airport intro/outro.
// Pure; called by src/export/preflight.js. Issue shape = preflight's issue().
import { tutorialSteps, tutorialOn, endCardRules } from '../runtime/sequence_rules.js';
import { resolvePreset, handoverOf } from '../shared/introoutro.js';

const iss = (severity, code, vi, en, ref = null, fix) => ({ severity, code, message_vi: vi, message_en: en, message: en, ref, ...(fix ? { fix } : {}) });
const HOSTS = { storeUrlAndroid: ['play.google.com'], storeUrlIos: ['apps.apple.com', 'itunes.apple.com'] };

export function editorChecks(level, events = null) {
  const out = [];
  const ad = (level.config && level.config.ad) || {};
  if (!ad.storeUrlAndroid && !ad.storeUrlIos) out.push(iss('warn', 'ad.no_store_url', 'Chưa có link cửa hàng (Google Play / App Store): nút CTA sẽ không mở được gì', 'No store link (Google Play / App Store): the CTA opens nothing', { kind: 'publish', id: 'store' }, 'Xuất bản › Link cửa hàng, ví dụ https://play.google.com/store/apps/details?id=com.horus.airport.tycoon'));
  for (const k of Object.keys(HOSTS)) {
    const u = ad[k];
    if (!u) continue;
    let host = '';
    try { const x = new URL(u); host = x.protocol === 'https:' ? x.hostname : ''; } catch { host = ''; }
    if (!host) out.push(iss('error', 'ad.bad_store_url', `Link cửa hàng không hợp lệ (cần https://): ${u}`, `Store link is not a valid https URL: ${u}`, { kind: 'publish', id: k }));
    else if (!HOSTS[k].includes(host)) out.push(iss('warn', 'ad.store_host', `Link ${k === 'storeUrlIos' ? 'iOS' : 'Android'} không trỏ tới ${HOSTS[k][0]}: ${host}`, `${k} does not point to ${HOSTS[k][0]}: ${host}`, { kind: 'publish', id: k }));
  }
  const nGate = (level.layout && level.layout.gates && level.layout.gates.length) || 4;
  const nSlot = (level.layout && level.layout.slots && level.layout.slots.length) || 4;
  const evSet = events ? new Set(events) : null;
  const preset = level.introOutro ? resolvePreset(level) : null;
  const handover = preset ? handoverOf(preset) || 0 : 0;
  if (tutorialOn(level)) {
    tutorialSteps(level).forEach((s, i) => {
      const ref = { kind: 'tutorial', id: s.id, index: i };
      const n = i + 1;
      const tg = s.target;
      if ((tg.kind === 'gate' || tg.kind === 'slot') && tg.index !== 'next' && tg.index != null && !(+tg.index >= 0 && +tg.index < (tg.kind === 'gate' ? nGate : nSlot))) out.push(iss('error', 'tutorial.bad_index', `Bước ${n}: không có ${tg.kind === 'gate' ? 'cổng' : 'bãi đỗ'} #${+tg.index + 1}`, `Step ${n}: no ${tg.kind} #${+tg.index + 1}`, ref));
      if (tg.kind === 'ui' && !tg.id) out.push(iss('error', 'tutorial.no_ui', `Bước ${n}: chưa chọn phần tử giao diện`, `Step ${n}: no UI element picked`, ref));
      if (s.done.type === 'event' && evSet && !evSet.has(s.done.event)) out.push(iss('error', 'tutorial.bad_event', `Bước ${n}: sự kiện "${s.done.event}" không tồn tại`, `Step ${n}: unknown event "${s.done.event}"`, ref));
      if (s.trigger.type === 'event' && evSet && !evSet.has(s.trigger.event)) out.push(iss('error', 'tutorial.bad_event', `Bước ${n}: sự kiện bắt đầu "${s.trigger.event}" không tồn tại`, `Step ${n}: unknown trigger event "${s.trigger.event}"`, ref));
      if (!s.text && s.hand.style === 'none') out.push(iss('warn', 'tutorial.invisible', `Bước ${n}: không có chữ và không có bàn tay (người chơi không thấy gì)`, `Step ${n}: no text and no hand (nothing is shown)`, ref));
      if (s.done.type === 'unlock' && s.done.index != null && s.done.index !== 'next' && +s.done.index >= (s.done.kind === 'slot' ? nSlot : nGate)) out.push(iss('error', 'tutorial.bad_index', `Bước ${n}: điều kiện mở khóa #${+s.done.index + 1} không tồn tại`, `Step ${n}: unlock #${+s.done.index + 1} does not exist`, ref));
    });
  }
  const ec = endCardRules(level);
  if (ec.afterSeconds > 0 && ec.afterSeconds <= handover) out.push(iss('warn', 'endcard.too_early', `Màn kết hiện sau ${ec.afterSeconds} s, trước khi phần mở đầu xong (${handover} s)`, `End card after ${ec.afterSeconds} s shows before the intro ends (${handover} s)`, { kind: 'publish', id: 'endcard' }));
  if (preset) {
    for (const ph of ['intro', 'outro']) for (const b of (preset[ph] && preset[ph].scenes) || []) {
      if (b && b.track === 'camera' && !['follow', 'gameplay', 'shake', 'punch'].includes(b.kind) && !Array.isArray(b.pos)) out.push(iss('warn', 'io.airport_kind', `Mở đầu & Kết: khối camera "${b.kind}" (${b.id}) không có vị trí camera, sân bay bỏ qua`, `Intro/outro: camera block "${b.kind}" (${b.id}) has no pos, ignored by the airport`, { kind: 'introoutro', id: b.id }));
    }
  }
  return out;
}
