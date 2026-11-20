// 3-step guided tour of the main studio areas (owner OPTIMIZE; started from the Start page, src/app/start.jsx). Renders in
// its own root on <body>, so the dock shell needs no change: a spotlight box over the target element + a card next to it.
//   startTour()  (waits up to 6 s for the project frame)   window.__tour = {start, step(), close} (tests)
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { tx } from './ui_util.jsx';

export const TOUR_DONE_KEY = 'thomoc-tour-done';
const STEPS = [
  { sel: ['.dk-centre'], vi: ['1. Cảnh 3D', 'Đây là sân bay Map_1. Bấm vào một vật để chọn, kéo mũi tên để di chuyển. Bên trái là danh sách vật thể, bên phải là thuộc tính của vật đang chọn.'],
    en: ['1. 3D scene', 'This is the Map_1 airport. Click an object to select it, drag the arrows to move it. Left: the object list, right: the selected object\'s properties.'] },
  { sel: ['.dk-zone.dk-bottom'], vi: ['2. Chỉnh trò chơi', 'Các thẻ phía dưới: Lối chơi (tiền, tốc độ máy bay), Âm thanh (nghe, cắt, gán âm cho sự kiện) và Tối ưu (giảm dung lượng bằng một nút bấm).'],
    en: ['2. Tune the game', 'Bottom tabs: Gameplay (cash, plane speed), Audio (listen, trim, map sounds to events) and Optimise (shrink the file in one click).'] },
  { sel: ['[data-win="preview"]', '[data-win="publish"]'], vi: ['3. Chơi thử và xuất', 'Bấm Xem thử để chơi đúng bản quảng cáo. Khi ưng ý, bấm Xuất quảng cáo để tạo file cho từng mạng (AppLovin, Unity, Google…).'],
    en: ['3. Play and export', 'Press Preview to play the exact ad. When happy, press Export ad to build one file per network (AppLovin, Unity, Google…).'] },
];

let setStepExt = null, pending = null;
const rectOf = (sels) => {
  const rs = sels.map((s) => document.querySelector(s)).filter(Boolean).map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height);
  if (!rs.length) return null;
  const l = Math.min(...rs.map((r) => r.left)), t = Math.min(...rs.map((r) => r.top)), R = Math.max(...rs.map((r) => r.right)), B = Math.max(...rs.map((r) => r.bottom));
  return { left: l - 6, top: t - 6, width: R - l + 12, height: B - t + 12 };
};

function Tour() {
  const [step, setStep] = useState(-1);
  const [, tick] = useState(0);
  setStepExt = setStep;
  useEffect(() => { const f = () => tick((n) => n + 1); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  useEffect(() => { if (step >= 0) { const id = setInterval(() => tick((n) => n + 1), 400); return () => clearInterval(id); } return undefined; }, [step]);
  if (step < 0) return null;
  const s = STEPS[step];
  const r = rectOf(s.sel) || { left: innerWidth / 2 - 100, top: innerHeight / 2 - 50, width: 200, height: 100 };
  const [title, body] = tx(s.vi, s.en);
  const W = 320;
  const below = r.top + r.height + 190 < innerHeight;
  const top = below ? r.top + r.height + 12 : Math.max(12, r.top - 180);
  const left = Math.max(12, Math.min(innerWidth - W - 12, r.left + r.width / 2 - W / 2));
  const close = () => { setStep(-1); try { localStorage.setItem(TOUR_DONE_KEY, '1'); } catch { /* private mode */ } };
  return (
    <>
      <div class="tour-spot" style={{ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }} /> {/* preact 11: no automatic px */}
      <div class="tour-card" role="dialog" aria-label={title} data-tour-step={step} style={{ top: Math.min(top, innerHeight - 190) + 'px', left: left + 'px' }}>
        <h3>{title}</h3>
        <p>{body}</p>
        <footer>
          <span class="tour-dots">{STEPS.map((_, i) => <i key={i} class={i === step ? 'on' : ''} />)}</span>
          <button class="btn" data-tour="skip" onClick={close}>{tx('Bỏ qua', 'Skip')}</button>
          {step > 0 && <button class="btn" data-tour="back" onClick={() => setStep(step - 1)}>{tx('Quay lại', 'Back')}</button>}
          <button class="btn primary" data-tour="next" onClick={() => (step < STEPS.length - 1 ? setStep(step + 1) : close())}>{step < STEPS.length - 1 ? tx('Tiếp', 'Next') : tx('Bắt đầu làm', 'Start')}</button>
        </footer>
      </div>
    </>
  );
}

export function startTour() {
  clearInterval(pending);
  const t0 = Date.now();
  pending = setInterval(() => {
    if (document.querySelector('.dk-centre') || Date.now() - t0 > 6000) { clearInterval(pending); if (setStepExt) setStepExt(0); }
  }, 100);
}
export const tourDone = () => { try { return localStorage.getItem(TOUR_DONE_KEY) === '1'; } catch { return true; } };

if (typeof document !== 'undefined') {
  const el = document.createElement('div');
  el.id = 'thomoc-tour';
  document.body.appendChild(el);
  render(<Tour />, el);
  window.__tour = { start: startTour, close: () => setStepExt && setStepExt(-1) };
}
