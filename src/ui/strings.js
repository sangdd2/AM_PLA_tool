// In-ad texts (level.ui.strings overrides these). {name} placeholders are filled by fmt().
// Keys follow GAMEPLAY's UI_STRING_DEFAULTS (src/shared/schema.js, auto-filled into every level by normalizeLevel);
// values equal to those English defaults are treated as "not set" when the ad language is not English.
import * as Schema from '../shared/schema.js';
const GAMEPLAY_DEFAULTS = Schema.UI_STRING_DEFAULTS || {};
export const STRING_KEYS = [
  'cta', 'endcard.title', 'endcard.title.completed', 'endcard.title.timer', 'endcard.cash', 'endcard.retry',
  'unlock.free', 'unlock.done', 'unlock.confirm', 'unlock.unlocking', 'truck.ready', 'truck.busy', 'truck.collect', 'truck.amount', 'truck.loading',
  'dispatch.send', 'dispatch.collect', 'dispatch.idle', // dispatch.*: the removed global button (UIBTN), kept for old levels
  'wait.truck_loading', 'wait.machine_input', 'wait.no_logs', 'wait.need_tap', 'wait.truck_coming', 'wait.need_cash', 'toast.unlock',
  'tutorial.unlock', 'tutorial.dispatch', 'tutorial.collect', 'tutorial.wait', 'reward', 'currency',
  'taskbar.earn', 'taskbar.trucks', 'taskbar.unlock', 'taskbar.reward', 'taskbar.phase', 'taskbar.claim', 'taskbar.second', 'outro.upgrade',
];

export const DEFAULT_STRINGS = {
  en: {
    cta: 'Play now',
    'endcard.title': 'Build your airport!',
    'endcard.title.completed': 'Airport complete!',
    'endcard.title.timer': 'Time is up!',
    'endcard.cash': '{cash}',
    'endcard.retry': 'Retry',
    'unlock.free': 'FREE',
    'unlock.done': 'Unlocked!',
    'unlock.confirm': 'Unlock',
    'unlock.unlocking': 'Building…',
    'truck.ready': 'Refuel',
    'truck.busy': 'Station busy',
    'truck.collect': 'Collect',
    'truck.amount': '+{amount}',
    'truck.loading': '{n}/{m}',
    'dispatch.send': 'Send truck',
    'dispatch.collect': 'Collect',
    'dispatch.idle': 'Send truck',
    'wait.truck_loading': 'Refuelling {n}/{m}',
    'wait.machine_input': 'Boarding {n}/{m}',
    'wait.no_logs': 'Waiting for planes',
    'wait.need_tap': 'Tap to collect!',
    'wait.truck_coming': 'Plane on the way',
    'wait.need_cash': 'Need ${n}',
    'toast.unlock': 'Unlocked!',
    'tutorial.unlock': 'Tap to open the gate',
    'tutorial.dispatch': 'Tap the plane to send it to the gate',
    'tutorial.collect': 'Tap to collect the cash',
    'tutorial.wait': 'Wait for the refuel',
    reward: '+{amount}',
    currency: '$',
    'taskbar.earn': 'Earn {target}',
    'taskbar.trucks': 'Service {target} planes',
    'taskbar.unlock': 'Unlock {target} more',
    'taskbar.reward': '+{reward}',
    'taskbar.phase': 'Phase {n}',
    'taskbar.claim': 'Click to claim',
    'taskbar.second': 'Unlock the whole airport!',
    'outro.upgrade': 'UPGRADE',
  },
  vi: {
    cta: 'Chơi ngay',
    'endcard.title': 'Sân bay hoàn tất!',
    'endcard.title.completed': 'Sân bay hoàn tất!',
    'endcard.title.timer': 'Hết giờ!',
    'endcard.cash': '{cash}',
    'endcard.retry': 'Chơi lại',
    'unlock.free': 'MIỄN PHÍ',
    'unlock.done': 'Đã mở!',
    'unlock.confirm': 'Mở khóa',
    'unlock.unlocking': 'Đang xây…',
    'truck.ready': 'Đổ xăng',
    'truck.busy': 'Cây xăng bận',
    'truck.collect': 'Thu tiền',
    'truck.amount': '+{amount}',
    'truck.loading': '{n}/{m}',
    'dispatch.send': 'Gửi xe',
    'dispatch.collect': 'Thu tiền',
    'dispatch.idle': 'Gửi xe',
    'wait.truck_loading': 'Đang đổ xăng {n}/{m}',
    'wait.machine_input': 'Khách đang lên {n}/{m}',
    'wait.no_logs': 'Đang chờ máy bay',
    'wait.need_tap': 'Chạm để thu tiền!',
    'wait.truck_coming': 'Máy bay đang đến',
    'wait.need_cash': 'Cần ${n}',
    'toast.unlock': 'Đã mở khóa!',
    'tutorial.unlock': 'Chạm để mở cổng',
    'tutorial.dispatch': 'Chạm máy bay để ra cổng',
    'tutorial.collect': 'Chạm để thu tiền',
    'tutorial.wait': 'Chờ đổ xăng xong',
    reward: '+{amount}',
    currency: '$',
    'taskbar.earn': 'Kiếm {target}',
    'taskbar.trucks': 'Phục vụ {target} máy bay',
    'taskbar.unlock': 'Mở thêm {target}',
    'taskbar.reward': '+{reward}',
    'taskbar.phase': 'Giai đoạn {n}',
    'taskbar.claim': 'Nhấn để nhận',
    'taskbar.second': 'Mở hết sân bay!',
    'outro.upgrade': 'NÂNG CẤP',
  },
};

// Older Map4 projects saved translated defaults as literal overrides.
export function englishHudStrings(overrides = {}) {
  const strings = { ...overrides };
  for (const [key, value] of Object.entries(strings)) {
    if (value === DEFAULT_STRINGS.vi[key]) strings[key] = DEFAULT_STRINGS.en[key];
  }
  if (overrides['endcard.title'] === 'Xây đế chế sân bay của bạn!') strings['endcard.title'] = 'Build your airport empire!';
  if (overrides['endcard.retry'] === 'Chơi lại') strings['endcard.retry'] = 'Play again';
  return strings;
}

// strings for a language merged with overrides; empty override values fall back to the defaults
export function resolveStrings(overrides = {}, lang = 'en') {
  const base = DEFAULT_STRINGS[lang] || DEFAULT_STRINGS.en;
  const out = { ...DEFAULT_STRINGS.en, ...base };
  for (const [k, v] of Object.entries(overrides || {})) {
    if (typeof v !== 'string' || v === '') continue;
    if (lang !== 'en' && GAMEPLAY_DEFAULTS[k] === v) continue; // auto-filled English default
    out[k] = v;
  }
  // keys the author really set (not the auto-filled GAMEPLAY defaults)
  Object.defineProperty(out, '__explicit', { enumerable: false, value: Object.fromEntries(Object.entries(overrides || {}).filter(([k, v]) => typeof v === 'string' && v && GAMEPLAY_DEFAULTS[k] !== v)) });
  return out;
}

export function fmt(tpl, vars = {}) {
  return String(tpl ?? '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m));
}
// every money amount on screen: the currency sign of the strings table in front of the number ("$600"), as the popup and the truck pins
export const moneyOf = (S, v) => (S.currency ?? '$') + v;
