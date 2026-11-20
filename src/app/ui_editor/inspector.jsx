// Property inspector of the UI editor (owner UI): grouped sections (Nội dung, Chữ, Hình, Khung & nền, Bố cục, Hiệu ứng)
// for the selected element or child, Vietnamese labels with units, reset per property (↺) and for the whole element,
// undo/redo, per-state editing of the unlock button. Every edit is a merge patch in level.ui.overrides (style), a layout
// entry in level.view.layouts[o].hud[id] (position) or level.ui.strings (texts); the preview re-renders at once with the
// same createUI as the ad. Paths are ARRAYS (component ids contain dots: 'button.unlock').
import { useState } from 'preact/hooks';
import { componentSpec, tokenValue, ANIM, UNLOCK_STATES } from '../../ui/theme.js';
import { FONT_LIST } from '../../ui/fonts.js';
import { UI_STRING_DEFAULTS } from '../../shared/schema.js';

const L = (lang, vi, en) => (lang === 'en' ? en : vi);
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
export const getIn = (o, p) => p.reduce((a, k) => (a == null ? undefined : a[k]), o);
export function setIn(o, p, v) {
  let cur = o;
  for (let i = 0; i < p.length - 1; i++) {
    const k = p[i];
    if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = /^\d+$/.test(String(p[i + 1])) ? [] : {};
    cur = cur[k];
  }
  cur[p[p.length - 1]] = v;
  return o;
}
// delete o[p] and prune the objects left empty
export function deleteIn(o, p) {
  if (!o) return o;
  const stack = [];
  let cur = o;
  for (let i = 0; i < p.length - 1; i++) { if (!isObj(cur[p[i]])) return o; stack.push([cur, p[i]]); cur = cur[p[i]]; }
  delete cur[p[p.length - 1]];
  for (let i = stack.length - 1; i >= 0; i--) { const [par, k] = stack[i]; if (isObj(par[k]) && !Object.keys(par[k]).length) delete par[k]; }
  return o;
}

// ---- state definitions (docs/UI.md §8) ----------------------------------------------------------------------
export const STATE_INFO = {
  locked: { vi: 'Khóa', en: 'Locked', dvi: 'Công trình trước chưa mở nên chưa mua được (Unity CanShow và sim ẩn nút này; chỉ để xem trước / tùy biến).', den: 'Prerequisite not unlocked yet (Unity CanShow and the sim hide it; preview / custom only).' },
  poor: { vi: 'Chưa đủ tiền', en: 'Not enough cash', dvi: 'Mua được nhưng tiền < giá (sim: trạng thái "locked"; trong game là nút của bước hướng dẫn khi chưa đủ tiền).', den: 'Purchasable but cash < cost (the sim\'s "locked"; in game: the tutorial\'s unlock before you can afford it).' },
  affordable: { vi: 'Nút mở', en: 'Launcher', dvi: 'Đủ tiền (tiền ≥ giá) và công trình trước đã mở: ghim + giá (Unity ShowButton). Chạm để mở nút xác nhận.', den: 'Affordable (cash ≥ cost) and the previous building is unlocked: pin + price (Unity ShowButton). Tap opens the confirm.' },
  guided: { vi: 'Đang hướng dẫn', en: 'Guided', dvi: 'Nút bước hướng dẫn đang chỉ (có bàn tay), đủ tiền.', den: 'The tutorial points at it (hand shown) and it is affordable.' },
  confirm: { vi: 'Xác nhận', en: 'Confirm', dvi: 'Đã chạm nút mở: nút "Mở khóa" (bong bóng trắng, Unity Unlock) mở ngay trên nó; chạm để mua. Chạm chỗ khác thì đóng. Chỉ một nút xác nhận mở cùng lúc.', den: 'Launcher tapped: the "Unlock" bubble (Unity Unlock) opens above it; tap to buy. A tap elsewhere closes it. Only one confirm is open at a time.' },
  unlocking: { vi: 'Đang mở', en: 'Unlocking', dvi: 'Đã mua, đang chạy hoạt cảnh xây (không bấm được).', den: 'Purchased, build animation running (not tappable).' },
  unlocked: { vi: 'Đã mở', en: 'Unlocked', dvi: 'Huy hiệu "Đã mở" hiện chốc lát sau khi xây xong (kèm thông báo), rồi biến mất.', den: 'The "Unlocked" badge shows briefly after the build (with a toast), then disappears.' },
};
// UIBTN: truck button modes (Unity PATruckController buttonMode)
export const TRUCK_STATE_INFO = {
  ready: { vi: 'Đi lấy hàng', en: 'Ready', dvi: 'Xe đang đỗ và có xưởng cưa rảnh: chạm để gửi CHÍNH xe này đi lấy hàng (Unity buttonMode 2).', den: 'Parked and a sawmill is free: tap sends THIS truck (Unity buttonMode 2).' },
  busy: { vi: 'Bận', en: 'Busy', dvi: 'Xe đang đỗ nhưng mọi xưởng cưa đều bận: nút xám, không bấm được (Unity buttonMode 1).', den: 'Parked but every sawmill is busy: grey, not tappable (Unity buttonMode 1).' },
  collect: { vi: 'Thu tiền', en: 'Collect', dvi: 'Xe đã chất đủ hàng ở xưởng: chạm để thu tiền thưởng của xe này (Unity buttonMode 3).', den: "Loaded at the sawmill: tap collects this truck's reward (Unity buttonMode 3)." },
  emoji: { vi: 'Emoji giận', en: 'Angry emoji', dvi: 'Hết chỗ đỗ: xe chạy vòng qua và hiện emoji giận ở điểm rẽ (Unity ShowingEmoji). Không bấm được.', den: 'No free slot: the truck drives past and shows the angry emoji at the branch (Unity ShowingEmoji). Not tappable.' },
  loading: { vi: 'Đang nạp', en: 'Loading', dvi: 'Xe đang được chất hàng: Unity không có nút; vòng tiến độ tùy chọn (mặc định ẩn).', den: 'Being loaded: Unity shows no button; optional progress ring (hidden by default).' },
};

// in-ad texts (level.ui.strings keys) -> friendly names
const STRING_LABEL = {
  'taskbar.earn': ['Nhiệm vụ: kiếm tiền ({target})', 'Task: earn ({target})'], 'taskbar.trucks': ['Nhiệm vụ: xe tải ({target})', 'Task: trucks ({target})'], 'taskbar.unlock': ['Nhiệm vụ: mở khóa ({target})', 'Task: unlock ({target})'], 'taskbar.reward': ['Thưởng ({reward})', 'Reward ({reward})'], 'taskbar.phase': ['Chữ giai đoạn ({n})', 'Phase label ({n})'], 'taskbar.claim': ['Chữ nút nhận thưởng', 'Claim button text'], 'taskbar.second': ['Chữ thẻ thứ 2 (mặc định)', 'Second card text (default)'],
  cta: ['Chữ nút', 'Button text'], 'endcard.title': ['Tiêu đề (mọi lúc)', 'Title (always)'], 'endcard.title.completed': ['Tiêu đề khi xong', 'Title: completed'],
  'endcard.title.timer': ['Tiêu đề hết giờ', 'Title: time up'], 'outro.upgrade': ['Chữ nút nâng cấp', 'Upgrade button text'], 'endcard.cash': ['Dòng tiền', 'Cash line'], 'endcard.retry': ['Chữ nút', 'Button text'],
  'unlock.free': ['Khi miễn phí', 'When free'], 'unlock.done': ['Khi đã mở', 'When unlocked'], 'unlock.confirm': ['Nút xác nhận', 'Confirm'], 'unlock.unlocking': ['Khi đang mở', 'Unlocking'],
  'truck.ready': ['Đi lấy hàng', 'Ready'], 'truck.busy': ['Khi bận', 'Busy'], 'truck.collect': ['Thu tiền', 'Collect'], 'truck.amount': ['Số tiền', 'Amount'], 'truck.loading': ['Đang nạp', 'Loading'], 'dispatch.send': ['Gửi xe', 'Send'], 'dispatch.collect': ['Thu tiền', 'Collect'],
  'dispatch.idle': ['Khi chờ', 'Idle'], 'wait.truck_loading': ['Xe đang nạp', 'Truck loading'], 'wait.machine_input': ['Đang cưa', 'Sawing'], 'wait.no_logs': ['Chờ gỗ', 'No logs'],
  'wait.need_tap': ['Cần chạm', 'Need tap'], 'wait.truck_coming': ['Xe đang đến', 'Truck coming'], 'wait.need_cash': ['Thiếu tiền', 'Need cash'], 'toast.unlock': ['Khi mở khóa', 'On unlock'],
  'tutorial.unlock': ['Bước mở khóa', 'Unlock step'], 'tutorial.dispatch': ['Bước gửi xe', 'Dispatch step'], 'tutorial.collect': ['Bước thu tiền', 'Collect step'], 'tutorial.wait': ['Bước chờ', 'Wait step'],
  reward: ['Thưởng', 'Reward'], currency: ['Ký hiệu tiền', 'Currency'],
};

// ---- field catalogue -----------------------------------------------------------------------------------------
const WEIGHTS = [[400, 'Thường', 'Regular'], [600, 'Hơi đậm', 'Semibold'], [700, 'Đậm', 'Bold'], [800, 'Rất đậm', 'Extra bold'], [900, 'Đậm nhất', 'Black']];
const ANIM_LABEL = {
  none: ['Không', 'None'], pulse: ['Nhịp đập', 'Pulse'], bob: ['Nhấp nhô', 'Bob'], shine: ['Ánh sáng lướt', 'Shine'], tap: ['Chạm', 'Tap'], glow: ['Sáng lên', 'Glow'],
  wiggle: ['Lắc', 'Wiggle'], beat: ['Nhịp mạnh + lấp lánh', 'Beat + shine'], wobble: ['Lắc nhẹ', 'Wobble'], build: ['Đang xây (sọc chạy)', 'Building (stripes)'], pop: ['Bật ra', 'Pop'], slide: ['Trượt xuống', 'Slide'], fade: ['Hiện dần', 'Fade'], squash: ['Nén', 'Squash'], bounce: ['Nảy', 'Bounce'],
};
const SHADOW_PRESETS = [['', 'Không', 'None'], ['@soft', 'Mềm', 'Soft'], ['@drop', 'Nổi', 'Drop'], ['@glow', 'Phát sáng', 'Glow'], ['custom', 'Tùy chỉnh', 'Custom']];
const BG_TYPES = [['none', 'Không', 'None'], ['color', 'Màu', 'Colour'], ['gradient', 'Chuyển màu', 'Gradient'], ['image', 'Ảnh', 'Image']];

const textFields = (p = 'font.') => [
  { k: p + 'family', t: 'font', vi: 'Phông chữ', en: 'Font' },
  { k: p + 'size', t: 'num', min: 8, max: 96, step: 1, u: 'px', vi: 'Cỡ chữ', en: 'Font size' },
  { k: p + 'weight', t: 'select', opts: WEIGHTS, vi: 'Độ đậm', en: 'Weight' },
  { k: p + 'color', t: 'color', vi: 'Màu chữ', en: 'Text colour' },
  { k: p + 'align', t: 'seg', opts: [['left', '⇤ Trái', '⇤ Left'], ['center', '↔ Giữa', '↔ Centre'], ['right', 'Phải ⇥', 'Right ⇥']], vi: 'Căn lề', en: 'Align' },
  { k: p + 'stroke.width', t: 'num', min: 0, max: 8, step: 0.5, u: 'px', vi: 'Viền chữ', en: 'Outline' },
  { k: p + 'stroke.color', t: 'color', vi: 'Màu viền chữ', en: 'Outline colour' },
  { k: p + 'letterSpacing', t: 'num', min: -2, max: 10, step: 0.5, u: 'px', vi: 'Giãn chữ', en: 'Letter spacing' },
  { k: p + 'lineHeight', t: 'num', min: 0.8, max: 2, step: 0.05, u: '×', vi: 'Giãn dòng', en: 'Line height' },
];
const imageFields = (p) => [
  { k: p + 'image', t: 'image', vi: 'Ảnh', en: 'Image' },
  { k: p + 'size', t: 'num', min: 8, max: 240, step: 1, u: 'px', vi: 'Cỡ ảnh', en: 'Size' },
  { k: p + 'offset.0', t: 'num', min: -80, max: 80, step: 1, u: 'px', vi: 'Lệch ngang', en: 'Offset X' },
  { k: p + 'offset.1', t: 'num', min: -80, max: 80, step: 1, u: 'px', vi: 'Lệch dọc', en: 'Offset Y' },
  { k: p + 'tint', t: 'color', none: true, vi: 'Màu phủ', en: 'Tint' },
  { k: p + 'opacity', t: 'pct', vi: 'Độ mờ đục', en: 'Opacity' },
  { k: p + 'visible', t: 'toggle', def: true, vi: 'Hiện', en: 'Visible' },
];
const boxFields = [
  { k: 'bg.type', t: 'seg', opts: BG_TYPES, vi: 'Kiểu nền', en: 'Background' },
  { k: 'bg.color', t: 'color', vi: 'Màu nền', en: 'Colour', when: (s) => s.bg?.type === 'color' },
  { k: 'bg.from', t: 'color', vi: 'Màu đầu', en: 'From', when: (s) => s.bg?.type === 'gradient' },
  { k: 'bg.to', t: 'color', vi: 'Màu cuối', en: 'To', when: (s) => s.bg?.type === 'gradient' },
  { k: 'bg.angle', t: 'num', min: 0, max: 360, step: 15, u: '°', vi: 'Hướng chuyển', en: 'Angle', when: (s) => s.bg?.type === 'gradient' },
  { k: 'bg.image', t: 'image', vi: 'Ảnh nền', en: 'Image', when: (s) => s.bg?.type === 'image' },
  { k: 'border.width', t: 'num', min: 0, max: 12, step: 1, u: 'px', vi: 'Viền', en: 'Border' },
  { k: 'border.color', t: 'color', vi: 'Màu viền', en: 'Border colour', when: (s) => s.border?.width > 0 },
  { k: 'radius', t: 'num', min: 0, max: 99, step: 1, u: 'px', vi: 'Bo góc', en: 'Corner radius' },
  { k: 'shadow', t: 'shadow', vi: 'Đổ bóng', en: 'Shadow' },
  { k: 'opacity', t: 'pct', vi: 'Độ mờ đục', en: 'Opacity' },
];
const sizeFields = [
  { k: 'size.0', t: 'num', min: 0, max: 600, step: 1, uKey: 'sizeUnit', vi: 'Rộng', en: 'Width' },
  { k: 'size.1', t: 'num', min: 0, max: 400, step: 1, uKey: 'sizeUnit', vi: 'Cao', en: 'Height' },
  { k: 'sizeUnit', t: 'seg', opts: [['px', 'px', 'px'], ['%', '% màn hình', '% of screen']], def: 'px', vi: 'Đơn vị', en: 'Unit' },
  { k: 'sizeMode', t: 'seg', opts: [['min', 'Tối thiểu', 'Minimum'], ['fixed', 'Cố định', 'Fixed']], def: 'min', vi: 'Kiểu cỡ', en: 'Size mode' },
  { k: 'z', t: 'int', min: -10, max: 10, step: 1, vi: 'Lớp (z)', en: 'Layer (z)' },
];
const animFields = (which = ['press', 'idle', 'enter']) => [
  { k: 'anim.press', t: 'select', opts: ANIM.press.map((a) => [a, ...ANIM_LABEL[a]]), vi: 'Khi nhấn', en: 'On press' },
  { k: 'anim.idle', t: 'select', opts: ANIM.idle.map((a) => [a, ...ANIM_LABEL[a]]), vi: 'Khi chờ', en: 'Idle' },
  { k: 'anim.enter', t: 'select', opts: ANIM.enter.map((a) => [a, ...ANIM_LABEL[a]]), vi: 'Khi xuất hiện', en: 'Enter' },
].filter((f) => which.includes(f.k.slice(5)));
const barFields = [
  { k: 'color', t: 'color', vi: 'Màu thanh', en: 'Bar colour' },
  { k: 'track', t: 'color', vi: 'Màu rãnh', en: 'Track colour' },
  { k: 'height', t: 'num', min: 2, max: 16, step: 1, u: 'px', vi: 'Độ dày', en: 'Height' },
  { k: 'visible', t: 'toggle', def: true, vi: 'Hiện', en: 'Visible' },
];
const textPartFields = [...textFields('font.'),
  { k: 'offset.0', t: 'num', min: -80, max: 80, step: 1, u: 'px', vi: 'Lệch ngang', en: 'Offset X' },
  { k: 'offset.1', t: 'num', min: -80, max: 80, step: 1, u: 'px', vi: 'Lệch dọc', en: 'Offset Y' },
  { k: 'visible', t: 'toggle', def: true, vi: 'Hiện', en: 'Visible' }];

// a piece of the end card moves inside the panel (dragged on the stage or typed here)
const endOffsetFields = textPartFields.filter((f) => f.k.startsWith('offset.')).map((f) => ({ ...f, min: -600, max: 600 }));
const NO_TEXT = new Set(['hand', 'endcard.logo', 'endcard.icon', 'endcard.background', 'endcard.panel', 'endcard.cash', 'hud.money', 'hud.wait', 'button.unlock', 'button.dispatch', 'button.truck', 'popup.reward', 'hud.taskbar']);
// UIBTN: truck button extras (the label pill box, world size, guided ring)
const orientScale = [
  { k: 'scalePortrait', t: 'num', def: 1, min: 0.3, max: 5, step: 0.05, u: '×', vi: 'Scale (màn dọc)', en: 'Scale (portrait)' },
  { k: 'scaleLandscape', t: 'num', def: 1, min: 0.3, max: 5, step: 0.05, u: '×', vi: 'Scale (màn ngang)', en: 'Scale (landscape)' },
];
const truckFields = {
  label: boxFields.filter((f) => f.k !== 'opacity').map((f) => ({ ...f, k: 'labelBox.' + f.k, when: f.when ? (s) => f.when(s.labelBox || {}) : undefined })),
  world: [
    { k: 'worldSize', t: 'num', min: 0, max: 20, step: 0.1, u: 'm', vi: 'Cỡ theo thế giới', en: 'World size' },
    { k: 'minScale', t: 'num', min: 0.5, max: 3, step: 0.05, u: '×', vi: 'Tỉ lệ nhỏ nhất', en: 'Min scale' },
    { k: 'maxScale', t: 'num', min: 0.5, max: 3, step: 0.05, u: '×', vi: 'Tỉ lệ lớn nhất', en: 'Max scale' },
    { k: 'scalePortrait', t: 'num', def: 1, min: 0.3, max: 5, step: 0.05, u: '×', vi: 'Scale (màn dọc)', en: 'Scale (portrait)' },
    { k: 'scaleLandscape', t: 'num', def: 1, min: 0.3, max: 5, step: 0.05, u: '×', vi: 'Scale (màn ngang)', en: 'Scale (landscape)' },
  ],
  guide: [
    { k: 'guide.ring', t: 'color', vi: 'Màu vòng hướng dẫn', en: 'Guide ring colour' },
    { k: 'guide.scale', t: 'num', min: 1, max: 1.6, step: 0.01, u: '×', vi: 'Phóng to khi hướng dẫn', en: 'Guided scale' },
  ],
};
// Task bar (Unity TaskLayer): the two card forms, the two milestone box forms, each with its own fields
const tbImg = (k, vi, en) => ({ k, t: 'image', vi, en });
const tbCol = (k, vi, en) => ({ k, t: 'color', vi, en });
const tbCard = [
  { id: 'image', vi: 'Thẻ thường: nền', en: 'Normal card: background', fields: [tbImg('image', 'Hình thẻ', 'Card image'), tbCol('color', 'Màu nền (khi không có hình)', 'Colour (no image)'), { k: 'visible', t: 'toggle', def: true, vi: 'Hiện thẻ', en: 'Visible' }] },
  { id: 'tbslider', vi: 'Thanh tiến độ của thẻ', en: 'Card slider', fields: [tbImg('trackImage', 'Hình rãnh', 'Track image'), tbCol('track', 'Màu rãnh (khi không có hình)', 'Track colour (no image)'), tbCol('fill', 'Màu thanh', 'Fill colour')] },
  { id: 'tbdesc', vi: 'Chữ mô tả nhiệm vụ', en: 'Description text', fields: textFields('font.') },
  { id: 'tbcount', vi: 'Chữ n/mục tiêu', en: 'n/target text', fields: textFields('countFont.') },
];
const tbCard2 = [
  { id: 'image', vi: 'Thẻ thứ 2: nền', en: 'Second card: background', fields: [tbImg('image', 'Hình thẻ (mặc định: như thẻ nhiệm vụ)', 'Card image (default: like the task card)'), tbCol('color', 'Màu nền (khi không có hình)', 'Colour (no image)'), { k: 'visible', t: 'toggle', def: true, vi: 'Hiện thẻ', en: 'Visible' }] },
  { id: 'tbdesc', vi: 'Chữ một dòng', en: 'One-line text', fields: textFields('font.') },
];
const tbCardDone = [
  { id: 'image', vi: 'Thẻ hoàn thành: nền', en: 'Completed card: background', fields: [tbImg('image', 'Hình thẻ', 'Card image'), tbCol('color', 'Màu nền (khi không có hình)', 'Colour (no image)'), tbImg('cashImage', 'Biểu tượng tiền', 'Cash icon')] },
  { id: 'tbclaim', vi: 'Chữ "Nhấn để nhận" (số tiền thưởng: phần Chữ thưởng)', en: '"Click to claim" text (reward amount: the Reward part)', fields: textFields('font.') },
];
const tbMsFields = (p) => [tbImg(p + 'boxImage', 'Hình hộp', 'Box image'), tbCol(p + 'boxColor', 'Màu hộp (khi không có hình)', 'Box colour (no image)'), tbImg(p + 'image', 'Biểu tượng', 'Icon image'), { k: p + 'iconScale', t: 'num', min: 0.3, max: 2, step: 0.05, u: '×', vi: 'Cỡ biểu tượng (so với hộp)', en: 'Icon size (vs the box)' }];
const tbMs = [
  { id: 'tbscale', vi: 'Cả hộp (khung + biểu tượng + số)', en: 'Whole box (frame + icon + number)', fields: [{ k: 'scale', t: 'num', min: 0.4, max: 3, step: 0.05, u: '×', vi: 'Tỉ lệ cả hộp', en: 'Box scale' }, { k: 'visible', t: 'toggle', def: true, vi: 'Hiện', en: 'Visible' }] },
  { id: 'tbms', vi: 'Hộp CHƯA ĐẠT', en: 'LOCKED box', fields: tbMsFields('') },
  { id: 'text', vi: 'Số thưởng (chưa đạt)', en: 'Number (locked)', fields: textFields('font.') },
];
const tbMsDone = [
  { id: 'tbms', vi: 'Hộp ĐÃ ĐẠT', en: 'REACHED box', fields: [...tbMsFields(''), tbImg('tickImage', 'Dấu tick (đã nhận)', 'Tick (claimed)')] },
  { id: 'text', vi: 'Số thưởng (đã đạt)', en: 'Number (reached)', fields: textFields('font.') },
];
// sections of an element: [{id, vi, en, fields}] (+ special ids 'content', 'layout', 'state')
export function sectionsFor(meta) {
  if (!meta) return [];
  const c = meta.comp;
  if (meta.part) {
    if (c === 'hud.taskbar' && meta.part === 'card') return tbCard;
    if (c === 'hud.taskbar' && meta.part === 'card2') return tbCard2;
    if (c === 'hud.taskbar' && meta.part === 'cardDone') return tbCardDone;
    if (c === 'hud.taskbar' && meta.part === 'milestone') return tbMs;
    if (c === 'hud.taskbar' && meta.part === 'milestoneDone') return tbMsDone;
    if (c === 'hud.taskbar' && meta.part === 'hand') return [{ id: 'image', vi: 'Bàn tay (mặc định: bàn tay hướng dẫn)', en: 'Hand (default: the tutorial hand)', fields: imageFields('').filter((f) => /^(image|size|offset\.\d|visible)$/.test(f.k)) }];
    if (meta.kind === 'image') return [{ id: 'image', vi: 'Hình / biểu tượng', en: 'Image / icon', fields: imageFields('') }];
    if (c === 'hud.taskbar' && meta.part === 'fill') return [{ id: 'bar', vi: 'Thanh tiến độ', en: 'Progress bar', fields: [{ k: 'image', t: 'image', vi: 'Ảnh khung thanh', en: 'Bar frame image' }, ...barFields] }, { id: 'tbinset', vi: 'Lề thanh xanh trong khung', en: 'Fill inset in the track', fields: [
      { k: 'inset.0', t: 'num', min: -20, max: 40, step: 0.5, u: 'px', vi: 'Lề trái', en: 'Left' }, { k: 'inset.1', t: 'num', min: -20, max: 40, step: 0.5, u: 'px', vi: 'Lề trên', en: 'Top' },
      { k: 'inset.2', t: 'num', min: -20, max: 40, step: 0.5, u: 'px', vi: 'Lề phải', en: 'Right' }, { k: 'inset.3', t: 'num', min: -20, max: 40, step: 0.5, u: 'px', vi: 'Lề dưới', en: 'Bottom' }] }];
    if (meta.kind === 'bar') return [{ id: 'bar', vi: 'Thanh tiến độ', en: 'Progress bar', fields: barFields }];
    return [{ id: 'content' }, { id: 'text', vi: 'Chữ', en: 'Text', fields: textPartFields }];
  }
  const out = [];
  if (!NO_TEXT.has(c)) out.push({ id: 'content' }, { id: 'text', vi: 'Chữ', en: 'Text', fields: textFields() });
  if (c === 'hand' || c === 'endcard.logo' || c === 'endcard.icon') out.push({ id: 'image', vi: 'Hình', en: 'Image', fields: imageFields('icon.').filter((f) => !/\.size$/.test(f.k)) });
  if (c === 'endcard.background') out.push({ id: 'box', vi: 'Nền', en: 'Background', fields: boxFields.filter((f) => /^(bg\.|opacity)/.test(f.k)) });
  else if (!['hand', 'endcard.logo', 'endcard.icon', 'endcard.title', 'endcard.cash', 'popup.reward'].includes(c)) out.push({ id: 'box', vi: 'Khung & nền', en: 'Box', fields: boxFields });
  if (c === 'button.truck') out.push({ id: 'tlabel', vi: 'Khung chữ trạng thái', en: 'Label pill', fields: truckFields.label }, { id: 'tguide', vi: 'Khi hướng dẫn', en: 'When guided', fields: truckFields.guide });
  if (c === 'endcard.panel') out.push({ id: 'gap', vi: 'Khoảng cách', en: 'Spacing', fields: [{ k: 'gap', t: 'num', min: 0, max: 60, step: 1, u: 'px', vi: 'Giãn cách', en: 'Gap' }] });
  out.push({ id: 'layout', vi: 'Bố cục', en: 'Layout', fields: c === 'hand' || c === 'endcard.logo' || c === 'endcard.icon' ? sizeFields.filter((f) => /^size\.\d|sizeUnit/.test(f.k)) : c.startsWith('endcard.') && !['endcard.panel', 'endcard.background'].includes(c) ? endOffsetFields : c.startsWith('endcard.') || c === 'popup.reward' ? [] : c === 'button.truck' ? [...sizeFields.filter((f) => f.k !== 'sizeUnit'), ...truckFields.world] : c === 'button.unlock' || c === 'hud.taskbar' || c === 'hud.money' ? [...sizeFields, ...orientScale] : sizeFields });
  if (c === 'endcard.logo' || c === 'endcard.icon') out.push({ id: 'anim', vi: 'Hiệu ứng', en: 'Animation', fields: animFields(['idle']) });
  else if (!c.startsWith('endcard.') || c === 'endcard.cta' || c === 'endcard.retry') out.push({ id: 'anim', vi: 'Hiệu ứng', en: 'Animation', fields: c === 'popup.reward' || c === 'hand' ? animFields(['enter']) : animFields() });
  return out;
}

// ---- colour helpers ---------------------------------------------------------------------------------------------
export function parseColor(c) {
  if (typeof c !== 'string') return { hex: '#000000', a: 1 };
  c = c.trim();
  let m = c.match(/^#([0-9a-f]{3})$/i);
  if (m) return { hex: '#' + [...m[1]].map((x) => x + x).join('').toLowerCase(), a: 1 };
  m = c.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i);
  if (m) return { hex: '#' + m[1].toLowerCase(), a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
  m = c.match(/^rgba?\(([^)]+)\)$/i);
  if (m) {
    const p = m[1].split(/[,\s/]+/).filter(Boolean).map(parseFloat);
    return { hex: '#' + p.slice(0, 3).map((v) => Math.max(0, Math.min(255, Math.round(v || 0))).toString(16).padStart(2, '0')).join(''), a: p.length > 3 ? p[3] : 1 };
  }
  if (c === 'white') return { hex: '#ffffff', a: 1 };
  if (c === 'transparent') return { hex: '#000000', a: 0 };
  return { hex: '#000000', a: 1 };
}
export function composeColor(hex, a) {
  if (a >= 0.999) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${+a.toFixed(2)})`;
}

// Text / number field that keeps what the user is typing across re-renders (the preview re-renders after every commit;
// a controlled input would be reset to the stored value before Enter). Commits on change (Enter / blur).
function Draft({ value, onCommit, ...rest }) {
  const [draft, setDraft] = useState(null);
  return <input {...rest} value={draft ?? (value ?? '')} onInput={(e) => setDraft(e.currentTarget.value)} onChange={(e) => { onCommit(e); setDraft(null); }} onBlur={() => setDraft(null)} />;
}

// ---- controls -----------------------------------------------------------------------------------------------------
// wide: the control goes on its own line under the label (image grids, shadow, 4-way choices)
function Row({ label, over, onReset, lang, children, wide, tip }) {
  const rs = over ? <button key="rs" class="ue-rs" title={L(lang, 'Về giá trị của theme', 'Back to the theme value')} onClick={onReset} data-ue-reset-prop="1">↺</button> : <i key="rs" class="ue-rs0" />;
  const ctl = <span key="c" class="pair">{children}</span>;
  return (
    <div class={'ue-row ue-prop' + (over ? ' over' : '') + (wide ? ' wide' : '')} title={tip || ''}>
      <span>{label}</span>
      {wide ? [rs, ctl] : [ctl, rs]}
    </div>
  );
}
function NumCtl({ f, v, set }) {
  const val = typeof v === 'number' ? v : '';
  return [
    <input key="r" type="range" min={f.min} max={f.max} step={f.step} value={typeof v === 'number' ? v : f.min} onInput={(e) => set(+e.currentTarget.value)} />,
    <Draft key="n" type="number" min={f.min} max={f.max} step={f.step} value={val} placeholder="—" onCommit={(e) => e.currentTarget.value !== '' && set(+e.currentTarget.value)} />,
  ];
}
function ColorCtl({ v, set, tokens, lang, none }) {
  const raw = v ?? '';
  const c = parseColor(tokenValue(raw, tokens) || '#000000');
  const empty = !raw;
  return [
    <input key="c" type="color" value={c.hex} onInput={(e) => set(composeColor(e.currentTarget.value, empty ? 1 : c.a))} title={L(lang, 'Chọn màu', 'Pick a colour')} />,
    <input key="a" class="ue-alpha" type="range" min="0" max="100" step="1" value={Math.round((empty ? 1 : c.a) * 100)} onInput={(e) => set(composeColor(c.hex, +e.currentTarget.value / 100))} title={L(lang, 'Độ trong suốt (alpha)', 'Alpha')} />,
    <Draft key="t" type="text" value={raw} placeholder={none ? L(lang, 'không', 'none') : ''} onCommit={(e) => set(e.currentTarget.value.trim())} />,
  ];
}
function ImageCtl({ v, set, assets, lang }) {
  return (
    <div class="ue-imgs">
      <button title={L(lang, 'Không có ảnh', 'No image')} class={!v ? 'on' : ''} onClick={() => set('')}>∅</button>
      {assets.ids().map((id) => <button key={id} title={id} class={v === id ? 'on' : ''} data-ue-img={id} style={`background-image:url("${assets.image(id)}")`} onClick={() => set(id)} />)}
    </div>
  );
}
function ShadowCtl({ v, set, tokens, lang }) {
  const preset = !v || v === 'none' ? '' : isObj(v) ? 'custom' : SHADOW_PRESETS.some((s) => s[0] === v) ? v : 'custom';
  const obj = isObj(v) ? v : { x: 0, y: 4, blur: 10, color: 'rgba(0,0,0,0.35)' };
  const upd = (k, x) => set({ ...obj, [k]: x });
  return (
    <div class="ue-shadow">
      <select value={preset} onChange={(e) => { const x = e.currentTarget.value; set(x === 'custom' ? obj : x || 'none'); }} data-ue-shadow="1">
        {SHADOW_PRESETS.map((s) => <option key={s[0]} value={s[0]}>{L(lang, s[1], s[2])}</option>)}
      </select>
      {preset === 'custom' ? (
        <div class="ue-sub">
          <label><span>X</span><Draft type="number" step="1" value={obj.x ?? 0} onCommit={(e) => upd('x', +e.currentTarget.value)} data-ue-sh="x" /><i>px</i></label>
          <label><span>Y</span><Draft type="number" step="1" value={obj.y ?? 0} onCommit={(e) => upd('y', +e.currentTarget.value)} data-ue-sh="y" /><i>px</i></label>
          <label><span>{L(lang, 'Nhòe', 'Blur')}</span><Draft type="number" min="0" step="1" value={obj.blur ?? 0} onCommit={(e) => upd('blur', Math.max(0, +e.currentTarget.value))} data-ue-sh="blur" /><i>px</i></label>
          <span class="pair"><ColorCtl v={obj.color} set={(c) => upd('color', c)} tokens={tokens} lang={lang} /></span>
        </div>
      ) : null}
    </div>
  );
}
function FontCtl({ v, set, lang }) {
  const cur = FONT_LIST.find((f) => v && v.includes(`"${f.family}"`));
  return (
    <select value={cur ? cur.id : ''} onChange={(e) => { const f = FONT_LIST.find((x) => x.id === e.currentTarget.value); set(f ? f.css : null); }} data-ue-font="1">
      <option value="">{L(lang, 'Theo theme', 'Theme default')}</option>
      {FONT_LIST.map((f) => <option key={f.id} value={f.id}>{f.family.replace(/^LC /, '')}{f.vi ? L(lang, ' (có tiếng Việt)', ' (Vietnamese)') : ''}{f.optional ? ` +${Math.round(f.bytes / 1024)} KB` : ''}</option>)}
    </select>
  );
}

// ---- the inspector --------------------------------------------------------------------------------------------
// props: {lang, meta, theme, overrides, base (override path array of the edit target), stateEdit (state or null),
//   previewState, setPreviewState, scope, setScope, hud (layout entry or null), hudDefault, orient, uiLang, strings, S,
//   issues, assets, ops:{set(pathArr, v), reset(pathArr), resetAll(), setHud(patch), resetHud(keys), setString(k, v)},
//   undo, redo, canUndo, canRedo, select(id), childList:[{id,label}], parentMeta}
export function Inspector(p) {
  const { lang, meta, theme, overrides, base, ops } = p;
  const [closed, setClosed] = useState(() => { try { return JSON.parse(localStorage.getItem('lcs.ue.closed') || '{}'); } catch { return {}; } });
  const toggle = (id) => { const n = { ...closed, [id]: !closed[id] }; setClosed(n); try { localStorage.setItem('lcs.ue.closed', JSON.stringify(n)); } catch { /* ignore */ } };
  if (!meta) return <p class="ue-note">{L(lang, 'Chọn một thành phần trong khung điện thoại hoặc trong cây bên trái.', 'Pick an element in the phone frame or in the tree.')}</p>;
  const tokens = theme.tokens || {};
  const spec = componentSpec(theme, meta.comp, p.previewState || undefined);
  const target = meta.part ? (spec.parts && spec.parts[meta.part]) || {} : spec;
  const isUnlock = meta.comp === 'button.unlock';
  const isTruck = meta.comp === 'button.truck';
  const SINFO = isTruck ? TRUCK_STATE_INFO : STATE_INFO;
  const SLIST = isTruck ? ['ready', 'busy', 'collect', 'emoji'] : UNLOCK_STATES;

  function field(f) {
    if (f.when && !f.when(target)) return null;
    let rel = f.k.split('.');
    let v = getIn(target, rel);
    if (v === undefined && f.def !== undefined) v = f.def;
    // array members (size.0, offset.1): merge patches replace arrays, so the whole array is written / reset
    const idx = /^d+$/.test(rel[rel.length - 1]) ? +rel[rel.length - 1] : -1;
    if (idx >= 0) rel = rel.slice(0, -1);
    const path = [...base, ...rel];
    const over = getIn(overrides, path) !== undefined;
    const set = idx < 0 ? (x) => ops.set(path, x) : (x) => { const a = (getIn(target, rel) || [0, 0]).slice(); while (a.length < 2) a.push(0); a[idx] = x; ops.set(path, a); };
    const reset = () => ops.reset(path);
    const lab = L(lang, f.vi, f.en);
    let ctl = null;
    const unit = f.uKey ? (getIn(target, [f.uKey]) === '%' ? '%' : 'px') : f.u;
    if (f.t === 'num' || f.t === 'int') ctl = [<NumCtl key="n" f={f} v={typeof v === 'string' ? tokenValue(v, tokens) : v} set={(x) => set(f.t === 'int' ? Math.round(x) : x)} />, unit ? <i key="u" class="ue-unit">{unit}</i> : null];
    else if (f.t === 'pct') ctl = [<input key="r" type="range" min="0" max="100" step="1" value={Math.round((v ?? 1) * 100)} onInput={(e) => set(+e.currentTarget.value / 100)} />, <Draft key="n" type="number" min="0" max="100" value={Math.round((v ?? 1) * 100)} onCommit={(e) => set(Math.max(0, Math.min(100, +e.currentTarget.value)) / 100)} />, <i key="u" class="ue-unit">%</i>];
    else if (f.t === 'color') ctl = <ColorCtl v={v} set={set} tokens={tokens} lang={lang} none={f.none} />;
    else if (f.t === 'select') ctl = <select value={v ?? ''} onChange={(e) => { const x = e.currentTarget.value; set(isNaN(+x) || x === '' ? x : +x); }}>{v === undefined ? <option value="">—</option> : null}{f.opts.map((o) => <option key={o[0]} value={o[0]}>{L(lang, o[1], o[2])}</option>)}</select>;
    else if (f.t === 'seg') ctl = <div class="ue-seg">{f.opts.map((o) => <button key={o[0]} class={(v ?? (f.k.endsWith('align') ? 'center' : '')) === o[0] ? 'on' : ''} onClick={() => set(o[0])} data-ue-seg={f.k + ':' + o[0]}>{L(lang, o[1], o[2])}</button>)}</div>;
    else if (f.t === 'toggle') ctl = <input type="checkbox" checked={v !== false} onChange={(e) => set(e.currentTarget.checked)} />;
    else if (f.t === 'image') ctl = <ImageCtl v={v} set={set} assets={p.assets} lang={lang} />;
    else if (f.t === 'shadow') ctl = <ShadowCtl v={v} set={set} tokens={tokens} lang={lang} />;
    else if (f.t === 'font') ctl = <FontCtl v={v} set={(x) => (x ? set(x) : reset())} lang={lang} />;
    return <Row key={f.k} label={lab} over={over} onReset={reset} lang={lang} wide={f.t === 'image' || f.t === 'shadow' || (f.t === 'seg' && f.opts.length > 3)}>{ctl}</Row>;
  }

  const section = (s, body) => (
    <details key={s.id} class="ue-sec" open={!closed[s.id]} data-ue-sec={s.id}>
      <summary onClick={(e) => { e.preventDefault(); toggle(s.id); }}>{L(lang, s.vi, s.en)}</summary>
      <div class="ue-secb">{body}</div>
    </details>
  );

  const hud = p.hud;
  const layoutBody = (fields) => {
    const rows = [];
    if (hud) {
      const d = p.hudDefault || {};
      const pv = hud.pivot || [0.5, 0.5];
      const near = (a, b) => Math.abs((a ?? 0.5) - b) < 1e-6;
      const nine = [0, 0.5, 1];
      const hOver = (k) => JSON.stringify(hud[k] ?? null) !== JSON.stringify(d[k] ?? null) && !(k === 'pivot' && !hud.pivot);
      rows.push(
        <div key="anchor" class={'ue-row ue-prop wide' + (hOver('anchor') || hOver('pivot') ? ' over' : '')}>
          <span>{L(lang, 'Neo (9 điểm)', 'Anchor (9-point)')}</span>
          {hOver('anchor') || hOver('pivot') ? <button class="ue-rs" title={L(lang, 'Về vị trí mặc định', 'Back to the default position')} onClick={() => p.ops.resetHud(['anchor', 'pivot', 'offset'])}>↺</button> : <i class="ue-rs0" />}
          <span class="pair">
            <div class="ue-nine" data-ue-nine="1">
              {nine.map((y) => nine.map((x) => (
                <button key={x + ',' + y} class={near(hud.anchor[0], x) && near(hud.anchor[1], y) && near(pv[0], x) && near(pv[1], y) ? 'on' : ''} title={`${x * 100}% / ${y * 100}%`}
                  onClick={() => p.ops.setHud({ anchor: [x, y], pivot: [x, y], offset: [x === 0 ? 8 : x === 1 ? -8 : 0, y === 0 ? 8 : y === 1 ? -8 : 0] })} data-ue-anchor={`${x},${y}`} />
              )))}
            </div>
            <span class="ue-muted ue-small">{L(lang, 'hoặc kéo trong khung', 'or drag in the frame')}</span>
          </span>
        </div>,
        <Row key="ax" label={L(lang, 'Neo X', 'Anchor X')} over={hOver('anchor')} onReset={() => p.ops.resetHud(['anchor'])} lang={lang}>
          <Draft type="number" step="0.5" value={+(hud.anchor[0] * 100).toFixed(2)} onCommit={(e) => p.ops.setHud({ anchor: [+e.currentTarget.value / 100, hud.anchor[1]] })} /><i class="ue-unit">%</i>
          <Draft type="number" step="0.5" value={+(hud.anchor[1] * 100).toFixed(2)} onCommit={(e) => p.ops.setHud({ anchor: [hud.anchor[0], +e.currentTarget.value / 100] })} title={L(lang, 'Neo Y', 'Anchor Y')} /><i class="ue-unit">% Y</i>
        </Row>,
        <Row key="off" label={L(lang, 'Lệch', 'Offset')} over={hOver('offset')} onReset={() => p.ops.resetHud(['offset'])} lang={lang}>
          <Draft type="number" step="1" value={hud.offset?.[0] ?? 0} onCommit={(e) => p.ops.setHud({ offset: [+e.currentTarget.value, hud.offset?.[1] ?? 0] })} /><i class="ue-unit">px X</i>
          <Draft type="number" step="1" value={hud.offset?.[1] ?? 0} onCommit={(e) => p.ops.setHud({ offset: [hud.offset?.[0] ?? 0, +e.currentTarget.value] })} /><i class="ue-unit">px Y</i>
        </Row>,
        <Row key="sc" label={L(lang, 'Tỉ lệ', 'Scale')} over={hOver('scale')} onReset={() => p.ops.resetHud(['scale'])} lang={lang}>
          <input type="range" min="0.4" max="2.5" step="0.05" value={hud.scale ?? 1} onInput={(e) => p.ops.setHud({ scale: +e.currentTarget.value })} />
          <Draft type="number" min="0.4" max="2.5" step="0.05" value={hud.scale ?? 1} onCommit={(e) => p.ops.setHud({ scale: +e.currentTarget.value })} /><i class="ue-unit">×</i>
        </Row>,
        <Row key="vis" label={L(lang, p.orient === 'portrait' ? 'Hiện (dọc)' : 'Hiện (ngang)', p.orient === 'portrait' ? 'Visible (portrait)' : 'Visible (landscape)')} over={hOver('visible')} onReset={() => p.ops.resetHud(['visible'])} lang={lang}>
          <input type="checkbox" checked={hud.visible !== false} onChange={(e) => p.ops.setHud({ visible: e.currentTarget.checked })} data-ue-visible="1" />
        </Row>,
      );
    }
    rows.push(...fields.map(field));
    if (!meta.part && (isUnlock || isTruck || meta.comp === 'button.dispatch' || !hud)) rows.push(field({ k: 'visible', t: 'toggle', def: true, vi: p.stateEdit ? `Hiện ở trạng thái "${L(lang, SINFO[p.stateEdit]?.vi || p.stateEdit, SINFO[p.stateEdit]?.en || p.stateEdit)}"` : 'Hiện (mọi trạng thái)', en: p.stateEdit ? `Visible in "${p.stateEdit}"` : 'Visible (all states)' }));
    if (isTruck && !meta.part) rows.unshift(<p key="nt" class="ue-note">{L(lang, 'Mỗi xe tải có nút riêng ngay trên xe (đi theo xe). Cỡ theo thế giới (m) nhân tỉ lệ camera, giữ trong khoảng tỉ lệ nhỏ nhất / lớn nhất; vùng chạm luôn ≥ 44 px.', 'Each truck has its own button right above it (it follows the truck). World size (m) times the camera scale, kept between min / max scale; the touch target stays ≥ 44 px.')}</p>);
    if (isUnlock && !meta.part) rows.unshift(<p key="n" class="ue-note">{L(lang, 'Trong game nút bám theo công trình; vị trí neo dùng khi không có công trình.', 'In game the button follows its building; the anchor is the fallback.')}</p>);
    return rows;
  };

  // Ẩn chữ: the CTA label is not drawn (theme hideText on the component; default off = missing)
  const hidePath = [...base, 'hideText'];
  const hideRow = meta.comp === 'cta' || meta.comp === 'endcard.cta' ? (
    <Row key="hideText" label={L(lang, 'Ẩn chữ', 'Hide text')} tip="hideText" over={getIn(overrides, hidePath) !== undefined} onReset={() => ops.reset(hidePath)} lang={lang}>
      <input type="checkbox" checked={target.hideText === true} onChange={(e) => ops.set(hidePath, e.currentTarget.checked)} data-ue-hide-text="1" />
    </Row>
  ) : null;
  const contentBody = () => [(meta.strings || []).length ? (meta.strings.map((k) => (
    <Row key={k} label={STRING_LABEL[k] ? L(lang, ...STRING_LABEL[k]) : k} tip={k} over={!!p.strings[k] && p.strings[k] !== (UI_STRING_DEFAULTS || {})[k]} onReset={() => ops.setString(k, '')} lang={lang} wide>
      <Draft type="text" value={p.strings[k] ?? ''} placeholder={p.S[k]} onCommit={(e) => ops.setString(k, e.currentTarget.value)} data-ue-str={k} />
    </Row>
  ))) : <p class="ue-note">{L(lang, 'Phần tử này hiện số / dữ liệu của game (không có chữ cố định).', 'This element shows game data (no fixed text).')}</p>, hideRow];

  const secs = sectionsFor(meta);
  return (
    <div class="ue-insp" data-ue-insp={meta.id}>
      <div class="ue-ihead">
        <div class="ue-crumb">
          {p.parentMeta ? [<button key="p" class="ue-link" onClick={() => p.select(p.parentMeta.id)} data-ue-parent="1">{L(lang, p.parentMeta.vi, p.parentMeta.en)}</button>, <span key="s" class="ue-muted"> › </span>] : null}
          <b>{L(lang, meta.vi, meta.en)}</b>
        </div>
        <div class="ue-tools">
          <button class="ue-btn" onClick={p.undo} disabled={!p.canUndo} title="Ctrl+Z" data-ue-undo="1">↶ {L(lang, 'Hoàn tác', 'Undo')}</button>
          <button class="ue-btn" onClick={p.redo} disabled={!p.canRedo} title="Ctrl+Shift+Z" data-ue-redo="1">↷ {L(lang, 'Làm lại', 'Redo')}</button>
          <span class="ue-grow" />
          <button class="ue-btn" onClick={ops.resetAll} data-ue-reset="1" title={L(lang, 'Bỏ mọi chỉnh sửa của phần tử này (mọi trạng thái)', 'Drop every edit of this element (all states)')}>{L(lang, 'Đặt lại tất cả', 'Reset all')}</button>
        </div>
        {p.childList.length ? (
          <div class="ue-kids">
            <span class="ue-muted">{L(lang, 'Phần con', 'Children')}:</span>
            {p.childList.map((c) => <button key={c.id} class="ue-chip" onClick={() => p.select(c.id)} data-ue-child={c.id}>{c.label}</button>)}
          </div>
        ) : null}
      </div>
      {isUnlock || isTruck ? (
        <div class="ue-card ue-states" data-ue-states={isTruck ? 'truck' : 'unlock'}>
          <div class="ue-seg ue-seg5">
            {SLIST.map((s) => <button key={s} class={p.previewState === s ? 'on' : ''} onClick={() => p.setPreviewState(s)} data-ue-istate={s} title={L(lang, SINFO[s].dvi, SINFO[s].den)}>{L(lang, SINFO[s].vi, SINFO[s].en)}</button>)}
          </div>
          {p.previewState && SINFO[p.previewState] ? <p class="ue-note">{L(lang, SINFO[p.previewState].dvi, SINFO[p.previewState].den)}</p> : <p class="ue-note">{L(lang, 'Đang xem trạng thái thật của game. Chọn một trạng thái để xem và sửa riêng.', 'Showing the live game state. Pick a state to preview and edit it.')}</p>}
          <div class="ue-scope"><span class="ue-muted">{L(lang, 'Sửa cho', 'Edit for')}</span>
            <div class="ue-seg">
              <button class={p.scope === 'all' ? 'on' : ''} onClick={() => p.setScope('all')} data-ue-scope="all">{L(lang, 'Mọi trạng thái', 'All states')}</button>
              <button class={p.scope === 'state' ? 'on' : ''} disabled={!p.previewState} onClick={() => p.setScope('state')} data-ue-scope="state">{p.previewState && SINFO[p.previewState] ? L(lang, 'Chỉ "' + SINFO[p.previewState].vi + '"', 'Only "' + SINFO[p.previewState].en + '"') : L(lang, 'Chọn trạng thái', 'Pick a state')}</button>
            </div>
          </div>
        </div>
      ) : null}
      {p.issues.map((c, i) => <p key={i} class="ue-note ue-warn">⚠ {lang === 'en' ? c.message_en : c.message_vi}</p>)}
      {secs.map((s) => {
        if (s.id === 'content') return section({ id: 'content', vi: 'Nội dung', en: 'Content' }, contentBody());
        if (s.id === 'layout') return (hud || s.fields.length || !meta.part) ? section(s, layoutBody(s.fields)) : null;
        const note = s.id === 'box' && target.bg && target.bg.type === 'image' ? <p key="n9" class="ue-note">{L(lang, 'Nền ảnh 9 mảnh: góc bo theo chính ảnh (Bo góc chỉ áp cho bóng / viền).', '9-slice image background: corners come from the image (radius only shapes the shadow / border).')}</p> : null;
        return section(s, [...s.fields.map(field), note]);
      })}
    </div>
  );
}
