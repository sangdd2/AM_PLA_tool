// Task bar view model (pure): snapshot.taskBar -> {cards, card, pct, phase, milestones}. Used by createUI (editor / playtest / export)
// and the UI editor preview. Snapshot: {totalSlots, done (completed count), tasks, visible:[<=1 active task (the 2nd card is static text, view.second) {id, kind, target, reward,
// progress, completed, claimed, cta, text}], hand (null | slot 0/1 of the card the first-time hand points at), milestones:[{at, reward, claimed}]}. Without `visible` (older sims) the first task not
// done and the next one are shown. Missing, disabled or no task = null (nothing drawn). The fill is done / totalSlots (no dots).
import { fmt, moneyOf } from './strings.js';
export const TASKBAR_IDS = ['taskBar', 'taskBar.fill', 'taskBar.card', 'taskBar.reward', 'taskBar.icon', 'taskBar.phase', 'taskBar.percent', 'taskBar.milestone'];
export function taskBarView(tb, S) {
  if (!tb || tb.enabled === false || !Array.isArray(tb.tasks) || !tb.tasks.length) return null;
  const tasks = tb.tasks, isDone = (t) => !!(t.done || t.claimed);
  const legacy = !Array.isArray(tb.visible);
  const doneN = typeof tb.done === 'number' ? tb.done : tasks.filter(isDone).length;
  const n = legacy ? Math.max(+tb.totalSlots || 0, tasks.length + 1) : Math.max(+tb.totalSlots || 0, 1);
  let vis = tb.visible;
  if (legacy) { const at = tasks.findIndex((t) => !isDone(t)); vis = at < 0 ? [] : tasks.slice(at, at + 1); }
  const cardOf = (t) => {
    const prog = +t.progress || 0, vars = { target: t.target, reward: moneyOf(S, t.reward), n: Math.min(t.target, Math.floor(prog)) };
    // complete = completed:true, claimed:false (claimable); a claimed task is never shown. Old sims (no `visible`): target reached = complete
    return { text: t.text || fmt(S['taskbar.' + t.kind] || S['taskbar.earn'], t.kind === 'earn' ? { ...vars, target: moneyOf(S, t.target) } : vars), count: `${vars.n}/${t.target}`, frac: t.target > 0 ? Math.min(1, Math.max(0, prog / t.target)) : 0, reward: fmt(S['taskbar.reward'], vars), complete: !t.claimed && (!!t.completed || (legacy && t.target > 0 && prog >= t.target)), cta: !!t.cta, index: t.index != null ? t.index : tasks.findIndex((x) => x.id === t.id) };
  };
  const cards = vis.slice(0, 1).map(cardOf); // ONE real task; card 2 = second.text
  const milestones = (Array.isArray(tb.milestones) ? tb.milestones : []).filter((m) => m && m.at > 0 && m.at <= n)
    .map((m) => ({ at: m.at, frac: m.at / n, count: fmt(S['taskbar.reward'], { reward: moneyOf(S, m.reward), target: m.at }), state: m.state || (m.claimed ? 'claimed' : doneN >= m.at ? 'reached' : 'locked') })); // m.state: editor preview only
  return { cards, card: cards[0] || null, pct: Math.min(1, doneN / n), phase: doneN + 1, milestones, hand: tb.hand === 0 ? 0 : null, second: { text: (typeof tb.secondText === 'string' && tb.secondText) || S['taskbar.second'] || '', frac: tb.secondTotal > 0 ? Math.min(1, Math.max(0, (+tb.secondDone || 0) / tb.secondTotal)) : 0, count: `${+tb.secondDone || 0}/${+tb.secondTotal || 0}` } };
}
