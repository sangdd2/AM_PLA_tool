// Field schema for the no-code Gameplay editor (CONTRACTS_V2 §1.2). Pure data + tiny helpers, no DOM.
// Every editable config / pacing / juice / goal / tutorial field: {path, group, type, unit, min, max, step, default?,
// label:{vi,en}, tip:{vi,en}, options?, affects:'pacing'|'visual'|'economy'|'session'}.
// `path` is a dotted path into the level (array indices allowed: "truckSlots.1.unlockCost").
// Defaults below are the Unity-faithful values (docs/RULES.md + C# serialized defaults); the tuned template overrides them.

// ---- defaults (Unity-faithful) -------------------------------------------------------------------------------------
export const PACING_DEFAULTS = {
  preStockSource: 0,       // logs already on the source pile at t=0
  preStockInput: 0,        // logs put in a sawmill input when it is unlocked
  preStockOutput: 0,       // planks ready in a sawmill output when it is unlocked ("warm-up")
  firstOrderSize: 0,       // planks the first order(s) need; 0 = truck capacity (trucks.requiredCargoCount)
  firstOrders: 1,          // how many orders use firstOrderSize
  firstOrderReward: 0,     // cash for those orders; 0 = proportional to size (reward * size / capacity)
  minPartialLoad: 1,       // trucks.collectAll: planks on the truck before it may leave (loaded as the sawmill makes them)
  dispatchWhen: 'parked',  // 'parked' (Unity: any parked truck can be sent) | 'stock' (only when a sawmill has the load ready)
  autoDispatchDelay: -1,   // s after a truck can be sent before it goes by itself; -1 = player must tap (Unity)
  autoCollectDelay: -1,    // s after a truck is loaded before the cash is collected by itself; -1 = player must tap (Unity)
  truckLoadPerPlank: 0.15, // s between planks landing on the truck (PAMachineView.transferJumpInterval)
  firstTruckDelay: 0,      // s before the first truck spawns (PATruckManager.BeginSpawning = 0)
  sawPipelined: false,     // true: the saw takes the next log while planks fly (Unity waits for both jumps)
  unlockSpawnTruck: false, // true: unlocking a parking slot calls a truck at once
  waitForFreeSlot: false,  // true: no truck spawns while every slot is full (Unity: it drives past with an emoji)
  hideUnaffordable: true,  // DEPRECATED (TRUCKBTN): no longer read; use ui.unlock.showWhenUnaffordable (UNLOCK_UI_DEFAULTS)
  unlockedFlash: 1,        // s a just-bought button stays in state 'unlocked'
  botReaction: 0.5,        // s, bot / pacingReport player reaction per tap
  maxFirstRewardSec: 20,   // preflight: first cash later than this (s of play after the first tap) is reported
  idleGapMax: 3,           // pacingReport: a gap longer than this with no visible progress is reported
};

export const JUICE_DEFAULTS = {
  // PATreeController / PALoggerController / PAForkliftController / PAMachineView lane feed: power 1.6, 0.4 s, 0.15 s, Linear
  logJump: { height: 1.6, duration: 0.4, stagger: 0.15, spin: 0, landSquash: 0, ease: 'linear' },
  // PASawmillMachine perfectLogJump (saw -> output) 1.6 / 0.4; truck load uses config.finalTransferDuration + pacing.truckLoadPerPlank
  productJump: { height: 1.6, duration: 0.4, stagger: 0.15, spin: 0, landSquash: 0, ease: 'linear' },
  // PAMoneyWalletUI: 28 coins, radius 180 px, explode 0.35 + punch 0.2 + delay 0.15 + fly 0.55 = 1.25 s, stagger 0.025
  cashBurst: { count: 28, spread: 180, duration: 1.25, stagger: 0.025, jump: 70 },
  unlockBuild: { duration: 0.5, dropHeight: 0, dust: false },
  camera: { guide: true, punch: 0 },
  audio: { master: 1, sfx: 1, music: 0.6 },
  // FX-only knobs (src/runtime/fx_common.js FX_DEFAULTS, visual only)
  fx: { enabled: true, particles: true, maxParticles: 160, sawdust: true, exhaust: true, truckMotion: true, treeFall: true,
    machineShake: true, sparkle: true, coins: true, maxCoins: 28, settle: 0.22, guideDelay: 1.6, guideSpeed: 2.2 },
};

// TRUCKBTN (CONTRACTS_V4, docs/TRUCKBTN.md): unlock launcher/confirm and truck-button settings. These keys are OPTIONAL in
// the level and are never written by normalizeLevel: defaults apply at read time (unlockSettings), so a level that never
// had them serialises unchanged (same rule as level.audio).
//   level.pacing.unlockConfirm        'twoStep' (Unity: ShowButton opens the Unlock confirm, the confirm buys) | 'oneStep'
//   level.ui.unlock.showWhenUnaffordable  true (UNLOCK: it is the element's turn but cash < cost -> 'locked': visible, dimmed,
//                                     price shown, not tappable) | false (Unity CanShow: hidden until cash >= cost)
//   level.ui.unlock.tutorialGate      false (Unity: SetTutorialGates has no caller) | true (during the tutorial only the
//                                     current unlock step's button can show / be bought; others: reason 'tutorial')
export const UNLOCK_CONFIRM_MODES = ['twoStep', 'oneStep'];
export const UNLOCK_UI_DEFAULTS = { unlockConfirm: 'twoStep', showWhenUnaffordable: true, tutorialGate: false };
export function unlockSettings(level) {
  const u = level?.ui?.unlock && typeof level.ui.unlock === 'object' ? level.ui.unlock : {};
  const mode = level?.pacing?.unlockConfirm;
  return {
    unlockConfirm: UNLOCK_CONFIRM_MODES.includes(mode) ? mode : UNLOCK_UI_DEFAULTS.unlockConfirm,
    showWhenUnaffordable: typeof u.showWhenUnaffordable === 'boolean' ? u.showWhenUnaffordable : UNLOCK_UI_DEFAULTS.showWhenUnaffordable,
    tutorialGate: typeof u.tutorialGate === 'boolean' ? u.tutorialGate : UNLOCK_UI_DEFAULTS.tutorialGate,
  };
}
// snapshot.wait.text (TRUCKBTN): read-time defaults per ad language (level.ui.lang, 'en' default); level.ui.strings[key]
// overrides. The need_* keys are new and never auto-filled into the level.
export const WAIT_STRINGS = {
  en: {
    'wait.need_dispatch': 'Tap the button on the truck to load wood', 'wait.need_collect': 'Tap to collect the cash',
    'wait.need_unlock': 'Tap to unlock', 'wait.need_confirm': 'Tap again to confirm', 'wait.need_tap': 'Tap to continue',
    'wait.truck_loading': 'Truck loading {n}/{m}', 'wait.machine_input': 'Sawing logs {n}/{m}', 'wait.no_logs': 'Waiting for logs',
    'wait.truck_coming': 'Truck on the way', 'wait.need_cash': 'Need ${n}',
  },
  vi: {
    'wait.need_dispatch': 'Bấm nút trên xe để lấy gỗ', 'wait.need_collect': 'Bấm để thu tiền',
    'wait.need_unlock': 'Bấm để mở khóa', 'wait.need_confirm': 'Bấm lần nữa để xác nhận', 'wait.need_tap': 'Chạm để tiếp tục',
    'wait.truck_loading': 'Xe tải đang nạp {n}/{m}', 'wait.machine_input': 'Đang cưa gỗ {n}/{m}', 'wait.no_logs': 'Đang chờ gỗ',
    'wait.truck_coming': 'Xe tải đang đến', 'wait.need_cash': 'Cần ${n}',
  },
};

export const GOAL_KINDS = ['timer', 'allUnlocks', 'cash', 'orders', 'unlockCount', 'taskBar'];
export const GOAL_DEFAULTS = { kind: 'allUnlocks', value: null, endCardDelay: 2.2, ctaAfter: null };
export const TUTORIAL_KINDS = ['unlock', 'dispatch', 'collect', 'custom'];
export const UI_STRING_DEFAULTS = {
  cta: 'Play now',
  'endcard.title': 'Build your lumber empire!',
  'endcard.retry': 'Retry',
  'tutorial.unlock': 'Tap to build the sawmill',
  'tutorial.dispatch': 'Tap to send the truck',
  'tutorial.collect': 'Tap to collect the cash',
  'tutorial.wait': 'Wait for the truck to load',
  'wait.truck_loading': 'Truck loading {n}/{m}',
  'wait.machine_input': 'Sawing logs {n}/{m}',
  'wait.no_logs': 'Waiting for logs',
  'wait.truck_coming': 'Truck on the way',
  'wait.need_cash': 'Need ${n}',
};

// ---- groups --------------------------------------------------------------------------------------------------------
export const GROUPS = [
  { id: 'session', label: { vi: 'Phiên chơi & mục tiêu', en: 'Session & goal' } },
  { id: 'pacing', label: { vi: 'Nhịp độ (phần thưởng đầu)', en: 'Pacing (first reward)' } },
  { id: 'economy', label: { vi: 'Kinh tế', en: 'Economy' } },
  { id: 'logger', label: { vi: 'Thợ đốn & cây', en: 'Logger & trees' } },
  { id: 'forklift', label: { vi: 'Xe nâng', en: 'Forklift' } },
  { id: 'sawmill', label: { vi: 'Xưởng cưa', en: 'Sawmill' } },
  { id: 'trucks', label: { vi: 'Xe tải', en: 'Trucks' } },
  { id: 'juice', label: { vi: 'Hiệu ứng (bay, tiền, mở khóa)', en: 'Juice (jumps, cash, unlocks)' } },
  { id: 'tutorial', label: { vi: 'Hướng dẫn', en: 'Tutorial' } },
];

// ---- fields --------------------------------------------------------------------------------------------------------
const L = (vi, en) => ({ vi, en });
const num = (path, group, unit, min, max, step, label, tip, affects = 'pacing', extra = {}) =>
  ({ path, group, type: 'number', unit, min, max, step, label, tip, affects, ...extra });
const bool = (path, group, label, tip, affects = 'pacing') => ({ path, group, type: 'boolean', label, tip, affects });
const sel = (path, group, options, label, tip, affects = 'pacing') => ({ path, group, type: 'select', options, label, tip, affects });

export const FIELDS = [
  // session & goal
  sel('goal.kind', 'session', GOAL_KINDS.map((v) => ({ value: v, label: {
    timer: L('Hết giờ', 'Timer'), allUnlocks: L('Mở khóa tất cả', 'All unlocks'), cash: L('Kiếm đủ tiền', 'Earn cash'),
    orders: L('Số đơn hàng', 'Orders delivered'), unlockCount: L('Số lần mở khóa', 'Unlock count'), taskBar: L('Xong thanh nhiệm vụ', 'Task bar done') }[v] })),
  L('Kiểu mục tiêu', 'Goal kind'), L('Điều kiện kết thúc phiên và hiện end card', 'What ends the session and shows the end card'), 'session'),
  num('goal.value', 'session', '', 0, 100000, 1, L('Giá trị mục tiêu', 'Goal value'),
    L('Giây (hết giờ), $ đã kiếm (tiền), số đơn, số lần mở khóa. Bỏ trống cho "mở khóa tất cả".', 'Seconds (timer), $ earned (cash), orders, unlocks. Empty for "all unlocks".'), 'session', { nullable: true }),
  num('goal.endCardDelay', 'session', 's', 0, 10, 0.1, L('Trễ end card', 'End card delay'), L('Thời gian outro trước end card (Unity 2.2 s)', 'Outro time before the end card (Unity 2.2 s)'), 'session'),
  num('goal.ctaAfter', 'session', 's', 0, 600, 1, L('Hiện CTA sau', 'Show CTA after'), L('Hiện nút tải game trong lúc chơi sau số giây này (trống = chỉ ở end card)', 'Show the install button during play after this many seconds (empty = end card only)'), 'session', { nullable: true }),
  num('config.playableDuration', 'session', 's', 10, 1000, 1, L('Thời lượng tối đa', 'Max duration'), L('Phiên luôn kết thúc khi hết giờ (sau 1 đơn hoặc +12 s)', 'The session always ends at this time (after one order or +12 s)'), 'session'),

  // pacing knobs
  num('pacing.preStockSource', 'pacing', 'log', 0, 36, 1, L('Gỗ có sẵn ở bãi', 'Logs pre-stocked at the pile'), L('Số khúc gỗ trên bãi nguồn lúc bắt đầu: xe nâng chạy ngay', 'Logs on the source pile at start: the forklift starts at once')),
  num('pacing.preStockInput', 'pacing', 'log', 0, 10, 1, L('Gỗ sẵn ở máy khi mở', 'Logs in a sawmill when built'), L('Gỗ đặt sẵn vào đầu vào máy cưa khi mở khóa', 'Logs placed in the sawmill input when it is unlocked')),
  num('pacing.preStockOutput', 'pacing', 'plank', 0, 20, 1, L('Ván sẵn khi mở máy (khởi động)', 'Planks ready when built (warm-up)'), L('Ván thành phẩm có sẵn khi máy cưa vừa mở', 'Finished planks waiting when a sawmill is unlocked')),
  num('pacing.firstOrderSize', 'pacing', 'plank', 0, 30, 1, L('Kích thước đơn đầu', 'First order size'), L('Số ván đơn đầu cần (0 = sức chứa xe)', 'Planks the first order needs (0 = truck capacity)')),
  num('pacing.firstOrders', 'pacing', 'order', 0, 10, 1, L('Số đơn nhỏ đầu', 'Small first orders'), L('Bao nhiêu đơn đầu dùng kích thước trên', 'How many first orders use that size')),
  num('pacing.firstOrderReward', 'pacing', '$', 0, 10000, 5, L('Thưởng đơn đầu', 'First order reward'), L('0 = tỉ lệ theo số ván', '0 = proportional to its planks'), 'economy'),
  num('pacing.minPartialLoad', 'pacing', 'plank', 1, 30, 1, L('Tải tối thiểu (lấy hết)', 'Min load (collect all)'), L('Khi xe "lấy hết": ván được chất dần lên xe, đủ số tối thiểu này xe mới đi', 'With collect-all trucks: planks are loaded as they are made; the truck leaves once it holds this many')),
  sel('pacing.dispatchWhen', 'pacing', [{ value: 'parked', label: L('Khi xe đỗ', 'When parked') }, { value: 'stock', label: L('Khi đủ hàng', 'When stock is ready') }],
    L('Cho gửi xe khi', 'Truck can be sent'), L('Đủ hàng: nút gửi xe chỉ sáng khi máy có sẵn hàng cho đơn', 'Stock: the send button lights up only when a sawmill holds the load')),
  num('pacing.autoDispatchDelay', 'pacing', 's', -1, 10, 0.1, L('Tự gửi xe sau', 'Auto-send truck after'), L('-1 = người chơi phải bấm', '-1 = the player must tap')),
  num('pacing.autoCollectDelay', 'pacing', 's', -1, 10, 0.1, L('Tự thu tiền sau', 'Auto-collect after'), L('-1 = người chơi phải bấm (tiền liên tục khi ≥ 0)', '-1 = the player must tap (continuous cash when >= 0)')),
  num('pacing.truckLoadPerPlank', 'pacing', 's', 0.02, 1, 0.01, L('Thời gian chất mỗi ván', 'Truck load per plank'), L('Giây giữa hai ván lên xe (Unity 0.15)', 'Seconds between planks landing on the truck (Unity 0.15)')),
  num('pacing.firstTruckDelay', 'pacing', 's', 0, 30, 0.1, L('Xe đầu xuất hiện sau', 'First truck after'), L('Giây trước khi xe tải đầu tiên xuất hiện', 'Seconds before the first truck spawns')),
  bool('pacing.sawPipelined', 'pacing', L('Máy cưa nạp liên tục', 'Pipelined saw'), L('Máy nhận khúc tiếp theo trong lúc ván đang bay (Unity: chờ)', 'The saw takes the next log while planks fly (Unity waits)')),
  bool('pacing.unlockSpawnTruck', 'pacing', L('Mở bãi đỗ gọi xe ngay', 'New slot calls a truck'), L('Mở khóa bãi đỗ thì xe tải tới ngay', 'Unlocking a parking slot calls a truck at once')),
  bool('pacing.waitForFreeSlot', 'pacing', L('Xe chờ khi bãi đầy', 'Trucks wait for a free slot'), L('Không cho xe chạy ngang khi bãi đầy (Unity: xe chạy qua kèm biểu cảm)', 'No drive-by when every slot is full (Unity: the truck drives past with an emoji)')),
  // TRUCKBTN: replaces pacing.hideUnaffordable (deprecated, not read). UNLOCK: default on (dimmed 'locked' launcher with its price);
  // false = Unity CanShow (hidden until affordable).
  bool('ui.unlock.showWhenUnaffordable', 'pacing', L('Hiện nút mở khóa khi chưa đủ tiền', 'Show unlocks before they are affordable'), L('Mặc định bật: nút mờ kèm giá khi chưa đủ tiền (tắt = chỉ hiện khi đủ tiền, như Unity)', 'Default on: a dimmed button with its price while cash is short (off = shown only when affordable, as Unity)'), 'visual'),
  sel('pacing.unlockConfirm', 'pacing', [{ value: 'twoStep', label: L('Hai bước (Unity)', 'Two steps (Unity)') }, { value: 'oneStep', label: L('Một chạm', 'One tap') }],
    L('Xác nhận mở khóa', 'Unlock confirm'), L('Unity: chạm nút để mở nút xác nhận, chạm xác nhận để mua', 'Unity: the tap opens a confirm button, the confirm buys')),
  bool('ui.unlock.tutorialGate', 'tutorial', L('Khóa nút theo hướng dẫn', 'Tutorial gates unlocks'), L('Trong hướng dẫn chỉ nút của bước hiện tại hiện (Unity: tắt)', 'During the tutorial only the current step unlock shows (Unity: off)'), 'session'),
  num('pacing.unlockedFlash', 'pacing', 's', 0, 5, 0.1, L('Hiện trạng thái đã mở', 'Show "unlocked" for'), L('Giây nút ở trạng thái vừa mở', 'Seconds a just-bought button stays in the unlocked state'), 'visual'),
  num('pacing.botReaction', 'pacing', 's', 0.1, 3, 0.1, L('Phản xạ người chơi (đo)', 'Player reaction (measure)'), L('Dùng cho báo cáo nhịp độ và bot', 'Used by the pacing report and the bot'), 'session'),
  num('pacing.maxFirstRewardSec', 'pacing', 's', 5, 120, 1, L('Giới hạn tiền đầu', 'First reward limit'), L('Kiểm tra trước xuất bản: tiền đầu muộn hơn sẽ bị cảnh báo', 'Preflight warns when the first cash comes later'), 'session'),
  num('pacing.idleGapMax', 'pacing', 's', 1, 20, 0.5, L('Khoảng chờ tối đa', 'Max idle gap'), L('Báo cáo khoảng không có tiến triển dài hơn', 'Report gaps with no visible progress longer than this'), 'session'),

  // economy
  num('config.startingCash', 'economy', '$', 0, 10000, 10, L('Tiền ban đầu', 'Starting cash'), L('Tiền khi bắt đầu', 'Cash at start'), 'economy'),
  num('config.orderReward', 'economy', '$', 0, 10000, 10, L('Thưởng mỗi đơn', 'Reward per order'), L('Dự phòng khi cấp máy không có thưởng', 'Fallback when the machine level has no reward'), 'economy'),
  num('config.machineLevel1.orderReward', 'economy', '$', 0, 10000, 10, L('Thưởng đơn (cấp 1)', 'Order reward (level 1)'), L('Tiền một xe đầy hàng', 'Cash for a full truck'), 'economy'),
  num('config.machineLevel2.orderReward', 'economy', '$', 0, 10000, 10, L('Thưởng đơn (cấp 2)', 'Order reward (level 2)'), L('Khi đã mở máy cưa thứ hai', 'Once the second sawmill is open'), 'economy'),
  num('truckSlots.1.unlockCost', 'economy', '$', 0, 10000, 10, L('Giá bãi đỗ 2', 'Parking slot 2 cost'), L('Giá mở bãi đỗ thứ hai', 'Price of the second parking slot'), 'economy'),
  num('truckSlots.2.unlockCost', 'economy', '$', 0, 10000, 10, L('Giá bãi đỗ 3', 'Parking slot 3 cost'), L('Giá mở bãi đỗ thứ ba', 'Price of the third parking slot'), 'economy'),
  num('machines.0.unlockCost', 'economy', '$', 0, 10000, 10, L('Giá máy cưa 1', 'Sawmill 1 cost'), L('Unity: 0 (bước hướng dẫn)', 'Unity: 0 (tutorial step)'), 'economy'),
  num('machines.1.unlockCost', 'economy', '$', 0, 10000, 10, L('Giá máy cưa 2', 'Sawmill 2 cost'), L('Unity: 0', 'Unity: 0'), 'economy'),
  num('config.secondForkliftCost', 'economy', '$', 0, 10000, 10, L('Giá xe nâng 2', 'Second forklift cost'), L('Giá mua xe nâng thứ hai', 'Price of the second forklift'), 'economy'),

  // logger & trees
  num('config.logsPerTree', 'logger', 'log', 1, 12, 1, L('Gỗ mỗi cây', 'Logs per tree'), L('Số khúc gỗ một cây cho', 'Logs a felled tree gives')),
  num('config.loggerCarryCapacity', 'logger', 'log', 1, 12, 1, L('Thợ đốn mang', 'Logger carries'), L('Số khúc mang mỗi chuyến', 'Logs per trip')),
  num('config.loggerMoveSpeed', 'logger', 'm/s', 0.5, 30, 0.5, L('Tốc độ thợ đốn', 'Logger speed'), L('Tốc độ đi bộ', 'Walking speed')),
  num('config.treeChopDuration', 'logger', 's', 0.2, 10, 0.1, L('Thời gian chặt', 'Chop time'), L('Giây chặt một cây', 'Seconds to chop a tree')),
  num('config.treeFallDuration', 'logger', 's', 0.1, 5, 0.1, L('Thời gian cây đổ', 'Fall time'), L('Giây cây đổ', 'Seconds the tree falls')),
  num('config.treeRegrowDuration', 'logger', 's', 0.1, 60, 0.5, L('Thời gian mọc lại', 'Regrow time'), L('Giây trước khi cây mọc lại', 'Seconds before a tree is back')),
  num('config.sourceStorageCapacity', 'logger', 'log', 1, 36, 1, L('Sức chứa bãi gỗ', 'Pile capacity'), L('Số khúc tối đa trên bãi nguồn', 'Max logs on the source pile')),

  // forklift
  num('config.forkliftMoveSpeed', 'forklift', 'm/s', 0.5, 40, 0.5, L('Tốc độ xe nâng', 'Forklift speed'), L('Tốc độ chạy', 'Driving speed')),
  num('config.forkliftCarryCapacity', 'forklift', 'log', 1, 12, 1, L('Xe nâng chở', 'Forklift carries'), L('Số khúc mỗi chuyến', 'Logs per trip')),
  num('config.forkliftLoadDuration', 'forklift', 's', 0.05, 5, 0.05, L('Thời gian bốc', 'Load time'), L('Tối thiểu; còn chờ gỗ bay xong', 'Minimum; also waits for the log jumps')),
  num('config.forkliftUnloadDuration', 'forklift', 's', 0.05, 5, 0.05, L('Thời gian dỡ', 'Unload time'), L('Tối thiểu; còn chờ gỗ bay xong', 'Minimum; also waits for the log jumps')),

  // sawmill
  num('config.machineLevel1.processDurationPerLog', 'sawmill', 's', 0.1, 10, 0.05, L('Cưa mỗi khúc', 'Saw time per log'), L('Unity dùng giá trị cấp 1 cho mọi cấp', 'Unity uses the level-1 value for every level')),
  num('config.machineLevel1.laneCount', 'sawmill', '', 1, 3, 1, L('Số làn cưa', 'Saw lanes'), L('Số khúc cưa cùng lúc', 'Logs sawn at the same time')),
  num('config.machineInputStorageCapacity', 'sawmill', 'log', 1, 10, 1, L('Sức chứa đầu vào', 'Input capacity'), L('Gỗ chờ cưa tối đa', 'Logs waiting at the saw')),
  num('config.outputPerLog', 'sawmill', 'plank', 1, 6, 1, L('Ván mỗi khúc', 'Planks per log'), L('Mỗi khúc gỗ cho bao nhiêu ván (dự phòng; máy có giá trị riêng)', 'Planks per log (fallback; each machine has its own)')),
  num('machines.0.outputPerInputLog', 'sawmill', 'plank', 1, 6, 1, L('Ván mỗi khúc (máy 1)', 'Planks per log (sawmill 1)'), L('Mỗi ván là một vật bay riêng', 'Each plank is its own flying item')),
  num('machines.1.outputPerInputLog', 'sawmill', 'plank', 1, 6, 1, L('Ván mỗi khúc (máy 2)', 'Planks per log (sawmill 2)'), L('Mỗi ván là một vật bay riêng', 'Each plank is its own flying item')),

  // trucks
  // PINFIX: truck pin (dispatch / collect button) placement and layer, docs/PINFIX.md. Never moved by the runtime.
  num('trucks.pin.offset.0', 'trucks', 'm', -5, 5, 0.01, L('Lệch anchor ngang (X)', 'Anchor offset across (X)'), L('Mét so với truck.tip. 0 = đúng anchor', 'Metres from truck.tip; 0 = exact anchor'), 'visual', { nullable: true }),
  num('trucks.pin.offset.1', 'trucks', 'm', -5, 5, 0.01, L('Độ cao / lệch anchor (Y)', 'Height / anchor offset (Y)'), L('Mét lên trên truck.tip', 'Metres above truck.tip'), 'visual', { nullable: true }),
  num('trucks.pin.offset.2', 'trucks', 'm', -5, 5, 0.01, L('Lệch anchor sâu (Z)', 'Anchor offset depth (Z)'), L('Mét theo trục trước/sau của xe', 'Metres along the truck front/back'), 'visual', { nullable: true }),
  num('trucks.pin.scale', 'trucks', '×', 0.3, 3, 0.05, L('Kích thước nút xe', 'Truck pin size'), L('Nhân kích thước nút xe tải. Để trống (Unity) = 1', 'Multiplies the truck pin size. Empty (Unity) = 1'), 'visual', { nullable: true }),
  num('trucks.pin.zIndex', 'trucks', '', 0, 50, 1, L('Thứ tự lớp', 'Layer order'), L('Từ 10 trở lên: nút xe nằm trên HUD (mặc định 10). Dưới 10: nằm dưới HUD', '10 or more: pins above the HUD (default 10). Below 10: under the HUD'), 'visual', { default: 10, nullable: true }),
  // PINFIX per model (perModel.<truck_1|truck_2|truck_3>): height and size override; the other axes stay level-wide
  ...['truck_1', 'truck_2', 'truck_3'].flatMap((m, i) => [
    num(`trucks.pin.perModel.${m}.offset.1`, 'trucks', 'm', -5, 5, 0.01, L(`Mẫu ${i + 1}: độ cao (Y)`, `Model ${i + 1}: height (Y)`), L(`Chỉ xe mẫu ${m}`, `Only the ${m} truck`), 'visual', { nullable: true }),
    num(`trucks.pin.perModel.${m}.scale`, 'trucks', '×', 0.3, 3, 0.05, L(`Mẫu ${i + 1}: kích thước`, `Model ${i + 1}: size`), L(`Chỉ xe mẫu ${m}`, `Only the ${m} truck`), 'visual', { nullable: true }),
  ]),
  num('trucks.requiredCargoCount', 'trucks', 'plank', 1, 30, 1, L('Sức chứa xe', 'Truck capacity'), L('Số ván một đơn đầy', 'Planks in a full order')),
  bool('trucks.collectAll', 'trucks', L('Xe lấy hết hàng có sẵn', 'Truck collects what is ready'), L('Unity bật: xe lấy ván đang có (thưởng theo tỉ lệ)', 'On in Unity: the truck takes the planks that are ready (pro-rata reward)')),
  num('config.truckMoveSpeed', 'trucks', 'm/s', 1, 60, 1, L('Tốc độ xe tải', 'Truck speed'), L('Tốc độ chạy', 'Driving speed')),
  num('config.truckMoveGap', 'trucks', 'm', 0, 40, 0.5, L('Khoảng cách chờ giữa các xe tải (m)', 'Truck waiting gap (m)'), L('Xe chờ khi xe phía trước gần hơn khoảng này. 0 = tắt', 'A truck waits while the truck ahead is closer than this. 0 = off')),
  num('config.emojiPauseDuration', 'trucks', 's', 0.1, 10, 0.1, L('Thời gian dừng hiện emoji (s)', 'Emoji pause (s)'), L('Xe hết chỗ đỗ dừng ở điểm rẽ để hiện emoji giận bấy nhiêu giây (Unity emojiPauseDuration)', 'A no-slot truck stops at the branch for this long showing the angry emoji (Unity emojiPauseDuration)')),
  num('config.truckSpawnInterval', 'trucks', 's', 0.5, 60, 0.5, L('Xe mới mỗi', 'New truck every'), L('Giây giữa hai xe', 'Seconds between trucks')),
  num('config.maxActiveTrucks', 'trucks', '', 1, 8, 1, L('Số xe tối đa', 'Max trucks'), L('Xe trên bản đồ cùng lúc', 'Trucks on the map at once')),
  num('config.finalTransferDuration', 'trucks', 's', 0.05, 3, 0.05, L('Thời gian ván bay lên xe', 'Plank flight to truck'), L('Mỗi ván bay bao lâu', 'Flight time of each plank')),

  // juice
  num('juice.logJump.height', 'juice', 'm', 0, 6, 0.1, L('Độ cao gỗ bay', 'Log jump height'), L('Unity 1.6', 'Unity 1.6'), 'visual'),
  num('juice.logJump.duration', 'juice', 's', 0.05, 2, 0.05, L('Thời gian gỗ bay', 'Log jump time'), L('Ảnh hưởng nhịp độ (Unity chờ gỗ bay xong)', 'Affects pacing (Unity waits for jumps)')),
  num('juice.logJump.stagger', 'juice', 's', 0.01, 1, 0.01, L('Giãn cách gỗ bay', 'Log jump stagger'), L('Giây giữa hai khúc', 'Seconds between logs')),
  num('juice.logJump.spin', 'juice', 'turn', 0, 3, 0.25, L('Xoay khi bay', 'Spin'), L('Số vòng xoay mỗi lần bay', 'Turns per flight'), 'visual'),
  num('juice.logJump.landSquash', 'juice', '', 0, 0.5, 0.05, L('Nảy khi đáp', 'Land squash'), L('Độ bẹp khi chạm đất', 'Squash on landing'), 'visual'),
  sel('juice.logJump.ease', 'juice', ['linear', 'inQuad', 'outQuad', 'inOutQuad', 'outBack'].map((v) => ({ value: v, label: L(v, v) })), L('Kiểu chuyển động', 'Ease'), L('Unity: Linear', 'Unity: Linear'), 'visual'),
  num('juice.productJump.height', 'juice', 'm', 0, 6, 0.1, L('Độ cao ván bay', 'Plank jump height'), L('Unity 1.6', 'Unity 1.6'), 'visual'),
  num('juice.productJump.duration', 'juice', 's', 0.05, 2, 0.05, L('Thời gian ván bay', 'Plank jump time'), L('Cưa -> chồng ván; ảnh hưởng nhịp độ', 'Saw -> plank stack; affects pacing')),
  num('juice.productJump.spin', 'juice', 'turn', 0, 3, 0.25, L('Ván xoay', 'Plank spin'), L('Số vòng xoay', 'Turns per flight'), 'visual'),
  num('juice.cashBurst.count', 'juice', '', 1, 48, 1, L('Số tờ tiền', 'Notes per burst'), L('Unity 28', 'Unity 28'), 'visual'),
  num('juice.cashBurst.spread', 'juice', 'px', 0, 400, 10, L('Độ tung tiền', 'Cash spread'), L('Unity 180', 'Unity 180'), 'visual'),
  num('juice.cashBurst.duration', 'juice', 's', 0.3, 3, 0.05, L('Thời gian tiền bay', 'Cash flight'), L('Tiền hiển thị tăng khi tờ tiền đầu tới ví', 'The shown cash rises when the first coin lands'), 'visual'),
  num('juice.unlockBuild.duration', 'juice', 's', 0.1, 3, 0.1, L('Thời gian dựng', 'Build time'), L('Hiệu ứng khi mở khóa', 'Unlock build animation'), 'visual'),
  num('juice.unlockBuild.dropHeight', 'juice', 'm', 0, 20, 0.5, L('Độ cao rơi xuống', 'Drop height'), L('Công trình rơi từ trên xuống', 'The building drops in from above'), 'visual'),
  bool('juice.unlockBuild.dust', 'juice', L('Bụi khi dựng', 'Dust burst'), L('Bụi khi công trình đáp', 'Dust when the building lands'), 'visual'),
  bool('juice.camera.guide', 'juice', L('Camera dẫn hướng', 'Camera guide'), L('Camera lướt tới mục tiêu hướng dẫn', 'Camera glides to the tutorial target'), 'visual'),
  num('juice.camera.punch', 'juice', '', 0, 1, 0.05, L('Rung camera', 'Camera punch'), L('Rung nhẹ khi thu tiền / mở khóa', 'Small kick on cash / unlock'), 'visual'),
  // AUDIO: master/sfx/music buses (shared with the Audio Lab mixer; level.audio.<bus> overrides when set, docs/AUDIO.md)
  num('juice.audio.master', 'juice', '', 0, 1, 0.05, L('Âm lượng chung', 'Master volume'), L('0..1', '0..1'), 'visual'),
  num('juice.audio.sfx', 'juice', '', 0, 1, 0.05, L('Âm hiệu ứng', 'SFX volume'), L('0..1', '0..1'), 'visual'),
  num('juice.audio.music', 'juice', '', 0, 1, 0.05, L('Nhạc nền', 'Music volume'), L('0..1', '0..1'), 'visual'),

  bool('juice.fx.enabled', 'juice', L('Bật hiệu ứng', 'Effects on'), L('Tắt: không hạt, rung, nảy xe, camera dẫn hướng (vật vẫn bay)', 'Off: no particles, shakes, truck motion, camera guide (items still fly)'), 'visual'),
  bool('juice.fx.particles', 'juice', L('Hạt hiệu ứng', 'Particles'), L('Bụi, khói, lấp lánh', 'Dust, smoke, sparkles'), 'visual'),
  num('juice.fx.maxParticles', 'juice', '', 0, 400, 10, L('Số hạt tối đa', 'Particle cap'), L('Giới hạn hạt cùng lúc (máy yếu: thấp)', 'Live particle cap (low-end phones: lower)'), 'visual'),
  bool('juice.fx.sawdust', 'juice', L('Mùn cưa', 'Sawdust'), L('Mùn cưa khi máy chạy', 'Sawdust while the saw runs'), 'visual'),
  bool('juice.fx.exhaust', 'juice', L('Khói xe', 'Exhaust'), L('Khói ống xả xe tải', 'Truck exhaust puffs'), 'visual'),
  bool('juice.fx.truckMotion', 'juice', L('Xe nảy', 'Truck motion'), L('Nhún, nghiêng khi rẽ, rung khi chất hàng', 'Bounce, tilt on turns, load thunk'), 'visual'),
  bool('juice.fx.treeFall', 'juice', L('Cây đổ', 'Tree fall'), L('Cây đổ, gốc cây, mọc lại', 'Tree fall, stump, regrow pop'), 'visual'),
  bool('juice.fx.machineShake', 'juice', L('Máy rung', 'Machine shake'), L('Máy cưa rung khi chạy', 'Sawmill shakes while working'), 'visual'),
  bool('juice.fx.sparkle', 'juice', L('Lấp lánh khi mở khóa', 'Unlock sparkle'), L('Hiệu ứng nổ sáng khi mở khóa', 'Burst on every unlock'), 'visual'),
  bool('juice.fx.coins', 'juice', L('Tiền bay', 'Cash burst'), L('Tiền bay về ví khi thu tiền', 'Cash flies to the wallet on collect'), 'visual'),
  num('juice.fx.maxCoins', 'juice', '', 1, 64, 1, L('Số tờ tiền vẽ tối đa', 'Max notes drawn'), L('Giới hạn tiền hiển thị', 'Cap of notes drawn'), 'visual'),
  num('juice.fx.settle', 'juice', 's', 0.01, 1, 0.01, L('Thời gian nảy khi đáp', 'Landing settle time'), L('Cửa sổ nảy khi vật đáp (độ nảy = landSquash)', 'Squash window on landing (amount = landSquash)'), 'visual'),
  num('juice.fx.guideDelay', 'juice', 's', 0, 10, 0.1, L('Camera dẫn hướng sau', 'Camera guide after'), L('Giây không chạm trước khi camera tự dẫn', 'Seconds without touch before the camera guides'), 'visual'),
  num('juice.fx.guideSpeed', 'juice', '1/s', 0.1, 10, 0.1, L('Độ mạnh camera dẫn', 'Camera guide strength'), L('Tốc độ camera lướt tới mục tiêu', 'How fast the guide pans'), 'visual'),

  // tutorial
  bool('tutorial.enabled', 'tutorial', L('Bật hướng dẫn', 'Tutorial on'), L('Bàn tay chỉ các bước: xây máy -> gửi xe -> thu tiền', 'Hand guides: build sawmill -> send truck -> collect cash'), 'session'),
];

export const FIELD_BY_PATH = Object.fromEntries(FIELDS.map((f) => [f.path, f]));

// Presets the Gameplay editor can apply (merge-patches on the level, CONTRACTS_V2 §1.1).
export const PRESETS = [
  { id: 'unity', label: L('Giống Unity', 'Unity values'), patch: { pacing: { ...PACING_DEFAULTS }, juice: JSON.parse(JSON.stringify(JUICE_DEFAULTS)) } },
  { id: 'fastStart', label: L('Tiền đầu nhanh', 'Fast first reward'), patch: { pacing: { preStockSource: 8, preStockOutput: 4, firstOrderSize: 4, firstOrders: 1, firstOrderReward: 60, sawPipelined: true } } },
  { id: 'continuousCash', label: L('Tiền liên tục', 'Continuous cash'), patch: { pacing: { autoCollectDelay: 0.4, autoDispatchDelay: 0.6, dispatchWhen: 'parked' } } },
];

// ---- helpers -------------------------------------------------------------------------------------------------------
export function getPath(obj, path) {
  return path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), obj);
}
// Returns a copy of obj with path set (creates objects on the way). Pure.
export function setPath(obj, path, value) {
  const out = JSON.parse(JSON.stringify(obj));
  const keys = path.split('.');
  let o = out;
  for (let i = 0; i < keys.length - 1; i++) {
    if (o[keys[i]] == null || typeof o[keys[i]] !== 'object') o[keys[i]] = /^\d+$/.test(keys[i + 1]) ? [] : {};
    o = o[keys[i]];
  }
  o[keys[keys.length - 1]] = value;
  return out;
}
// Clamp/validate one value against its field. Returns {ok, value, reason?}.
export function checkField(path, value) {
  const f = FIELD_BY_PATH[path];
  if (!f) return { ok: true, value };
  if ((value === null || value === undefined) && f.nullable) return { ok: true, value: null }; // PINFIX: reset = clear the key
  if (f.type === 'number') {
    const v = Number(value);
    if (!Number.isFinite(v)) return { ok: false, value: f.min, reason: 'not a number' };
    if (v < f.min) return { ok: false, value: f.min, reason: `min ${f.min}` };
    if (v > f.max) return { ok: false, value: f.max, reason: `max ${f.max}` };
    return { ok: true, value: v };
  }
  if (f.type === 'boolean') return { ok: true, value: !!value };
  if (f.type === 'select') return f.options.some((o) => o.value === value) ? { ok: true, value } : { ok: false, value: f.options[0].value, reason: 'not an option' };
  return { ok: true, value };
}
export const levelSchema = () => ({ groups: GROUPS, fields: FIELDS });

// SAWMILL (CONTRACTS_V3): level.machineMarkers[machineId] = {pickup, inStart, inEnd, outStart, outSlots[], truckHandoff: [x,y,z]
// Unity world, jump: {height?, duration?, spin?}}. Defaults: src/shared/markers.js (Unity anchors through the machine pose),
// filled by normalizeLevel. Jump keys are optional overrides of level.juice for the machine's transfers.
export const MARKER_JUMP_FIELDS = [
  { key: 'height', unit: 'm', min: 0, max: 50, step: 0.1, label: { vi: 'Độ cao nhảy', en: 'Jump height' }, affects: 'visual' },
  { key: 'duration', unit: 's', min: 0.05, max: 5, step: 0.05, label: { vi: 'Thời gian bay', en: 'Flight time' }, affects: 'pacing' },
  { key: 'spin', unit: 'turns', min: -10, max: 10, step: 0.25, label: { vi: 'Xoay (vòng)', en: 'Spin (turns)' }, affects: 'visual' },
];
