// Host of the gameplay (GAMEPLAY REGISTRY, docs/GAMEPLAY_REGISTRY.md §4, docs/SHELL.md): fixed-step sim (DT) + pluggable
// view and input.
//   descriptor.createGameView(level, ctx) -> view   { update(snapshot, t, dt), resize?(), destroy(), cameraYaw?() }
//   descriptor.createInputController(level, host) -> ctl  { destroy() }   (inputMode 'joystick'; host.move(dx, dz), host.yaw())
// ctx = { container, bank, env, options, inputMode, cameraMode, gameplay, command(name, ...args) }. The view only reads snapshots;
// player input reaches the sim through ctx.command (= sim.cmd[name](...args), recorded so seek() replays it).
// Controls (RUNTIME-R, docs/RIVER_RUNTIME.md): speed, step(dt), seek(t) (deterministic re-sim replaying the recorded
// move commands), restart. Player moves are recorded by step index, like the sawmill's taps.
import { createAudio } from './audio.js';
import { DT } from '../shared/runtime_api.js'; // runtime rule API (no validate/pacing in the ad bundle)

export function createGameplayHost({ container, level: rawLevel, bank, env, options = {}, gameplay: gp }) {
  if (typeof gp.createGameView !== 'function') {
    throw new Error(`gameplay "${gp.id}" has no view: load its module first (src/games/loader.js loadGameplay)`);
  }
  let level = gp.normalizeLevel(rawLevel);
  const seed = options.seed ?? 1;
  let sim = null;
  let bot = null;
  let stepN = 0;
  let moves = []; // [{n, dx, dz}] player move commands (bot moves are not recorded: the bot is deterministic)
  let replaying = false;
  let pending = [];
  let evLog = []; // sim events since the last new sim (tests / studio probes; capped) // sim events since the last view frame (drained every step: the sim queue never grows)
  let speed = 1;
  // SHELL: tap-style commands (airport: unlock, ...) recorded by step index like the moves; returns the sim's result
  const command = (name, ...args) => {
    if (!sim || !sim.cmd || typeof sim.cmd[name] !== 'function') return undefined;
    if (!replaying) moves.push({ n: stepN, name, args });
    return sim.cmd[name](...args);
  };
  const ctx = { container, bank, env, options, inputMode: gp.inputMode, cameraMode: gp.cameraMode, gameplay: gp, command, getAudio: () => audio }; // audio: lazy, the sequence layer fires outro sfx blocks through it
  const view = gp.createGameView(level, ctx);
  // audio: the descriptor may map sim events to sounds (gp.createAudioCues(audio) -> {handle(events, t), cues}); the audio
  // context starts only on the first pointer down (the gesture rule of src/runtime/audio.js)
  // AUDIO-R8: the clip bank (options.audioAssets / pack audio) and synth = true: a river level with no clip still starts the context.
  // unlock() arms the module-level gesture listeners (window, capture), so the tap-to-play overlay outside #app also counts.
  const audio = createAudio({ assets: options.audioAssets || (bank && bank.audio) || null, level, juice: level.juice, enabled: options.audio !== false, synth: true });
  // SHELL: without a descriptor hook the catalog triggers map sim events to sounds (src/shared/audio.js audioEventOf)
  const cues = gp.createAudioCues ? gp.createAudioCues(audio) : { handle: (evs, t, o = {}) => audio.handle(evs, { t, instant: !!o.instant }), counts: {} };
  audio.unlock();
  const evListeners = new Set(); // AUDIO-R8 controls.onEvent: sim events of each frame (the Audio Lab monitor)
  const viewUpdate = (snap, t, dt, evs, instant = false) => {
    const sq = view.sequence;
    if (cues && !(sq && sq.audioSilenced && sq.audioSilenced(evs))) cues.handle(evs, t, { instant }); view.update(snap, t, dt, evs);
    if (evListeners.size) for (const ev of evs) for (const fn of evListeners) fn(ev, { replay: false });
  };
  const host = {
    move: (dx, dz) => { if (!replaying && sim) moves.push({ n: stepN, dx, dz }); sim.cmd.move(dx, dz); },
    yaw: () => (view.cameraYaw ? view.cameraYaw() : 0),
    container, level, command,
    get sim() { return sim; },
  };
  const input = gp.inputMode === 'joystick' && gp.createInputController ? gp.createInputController(level, host) : null;
  const onEnd = options.onEnd || (() => {});
  let ended = false;

  function newSim() {
    audio.reset(); // AUDIO-R8: restart / seek stop loops and drop delayed sounds (playable.js does the same)
    sim = gp.createSim(level, { seed });
    bot = options.autoplayBot && gp.createBot ? gp.createBot(level) : null;
    stepN = 0;
    ended = false;
    pending = [];
    evLog = [];
  }
  function advance() {
    if (bot) bot(sim);
    sim.step(DT);
    stepN++;
    for (const e of sim.drainEvents()) { pending.push(e); if (evLog.length < 5000) evLog.push(e); }
    if (pending.length > 2000) pending.splice(0, pending.length - 2000);
    if (sim.done && !ended) { ended = true; onEnd(sim.result); }
  }
  newSim();

  let running = false;
  let raf = 0;
  let last = 0;
  let acc = 0;
  let frameDt = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    frameDt = Math.min(0.25, (now - (last || now)) / 1000);
    last = now;
    acc += frameDt * speed;
    let n = 0;
    const maxSteps = Math.ceil((0.25 * Math.max(1, speed)) / DT);
    while (acc >= DT && !sim.done && n < maxSteps) { advance(); acc -= DT; n++; }
    if (n >= maxSteps) acc = 0;
    viewUpdate(sim.snapshot(), sim.t, frameDt * speed, pending.splice(0));
    if (sim.done && !ended) { ended = true; onEnd(sim.result); }
  }

  const pause = () => { running = false; cancelAnimationFrame(raf); };
  const start = () => { if (running) return; running = true; last = 0; raf = requestAnimationFrame(frame); };
  const controls = {
    // test/preview: turn the descriptor bot on or off (takes effect at the next step; the sim is kept)
    autoplay(on) { bot = on && gp.createBot ? gp.createBot(level) : null; return !!bot; },
    setSpeed(n) { speed = Math.max(0.05, Math.min(16, +n || 1)); return speed; },
    get speed() { return speed; },
    // advance round(dt/DT) fixed steps and draw one frame; does not change running/paused
    step(dt = DT) {
      const k = Math.max(1, Math.round(dt / DT));
      for (let i = 0; i < k && !sim.done; i++) advance();
      viewUpdate(sim.snapshot(), sim.t, k * DT, pending.splice(0)); // sim time passes: view timers (end card, dolly) follow
      return { t: sim.t, step: stepN };
    },
    // deterministic re-simulation from the start to round(t/DT), replaying the recorded moves at their step index
    seek(t) {
      const target = Math.max(0, Math.round(Math.max(0, +t || 0) / DT));
      const wasRunning = running;
      pause();
      const keep = moves.filter((m) => m.n < target);
      newSim();
      replaying = true;
      let i = 0;
      try {
        while (stepN < target && !sim.done) {
          while (i < keep.length && keep[i].n === stepN) { const m = keep[i]; if (m.name) sim.cmd[m.name](...m.args); else sim.cmd.move(m.dx, m.dz); i++; }
          advance();
        }
      } finally { replaying = false; }
      moves = keep;
      acc = 0;
      pending = [];
      viewUpdate(sim.snapshot(), sim.t, 0, [], true);
      if (wasRunning) start();
      return { t: sim.t, step: stepN, done: sim.done };
    },
    get t() { return sim.t; },
    getEvents: () => evLog.slice(), // the sim's events since t = 0
    getTaps: () => moves.filter((m) => m.name).map((m) => ({ t: +(m.n * DT).toFixed(4), name: m.name, args: m.args })), // player commands
    // AUDIO-R8: mute, pause (ad lifecycle: the loops freeze) and the Audio Lab monitor hooks
    setMuted(m) { audio.setMuted(m); return audio.muted; },
    get muted() { return audio.muted; },
    onEvent(fn) { evListeners.add(fn); return () => evListeners.delete(fn); },
    get done() { return sim.done; },
    get result() { return sim.result; },
    get running() { return running; },
    stats() { return view.stats ? view.stats() : null; },
  };

  return {
    start,
    pause() { pause(); audio.suspend(); },
    resume() { audio.resume(); start(); },
    get audio() { return audio; },
    // studio tabs (Mở đầu & Kết, Âm thanh) swap the level: new sim from t = 0 (the view keeps its camera/HUD layout)
    setLevel(next) { level = gp.normalizeLevel(next); host.level = level; audio.setLevel && audio.setLevel(level); pause(); newSim(); moves = []; acc = 0; start(); },
    restart() {
      pause();
      newSim();
      moves = [];
      acc = 0;
      start();
    },
    fastForward(seconds) { const t0 = sim.t; const k = Math.round(seconds / DT); for (let i = 0; i < k && !sim.done; i++) advance(); viewUpdate(sim.snapshot(), sim.t, 0, pending.splice(0), true); return { t0, t: sim.t, done: sim.done }; },
    screenshot() { return view.screenshot ? view.screenshot() : null; },
    controls,
    destroy() { pause(); audio.destroy(); input && input.destroy && input.destroy(); view.destroy && view.destroy(); }, // R15: close the audio context (a closed Preview kept its music playing)
    get sim() { return sim; },
    get view() { return view; },
    get audioLog() { return audio.log(); }, // play log of the audio runtime (tests; capped)
    get audioCounts() { return cues ? cues.counts : {}; }, // accepted plays per cue name (tests)
    get level() { return level; },
  };
}
