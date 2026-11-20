// applovin: MRAID host. The playable must not touch the DOM before the MRAID 'ready' event (POLICY.applovin.
// noDomBeforeReady): this strategy waits for the event with no timer while mraid is still loading, and the base does
// not start the bounded answer timer for this profile. A page with no mraid object runs standalone after T_HOST.
// CTA is mraid.open(url). Tracking (EDITOR): ALPlayableAnalytics.trackEvent(<AppLovin name>) when the host provides it;
// studio events map to DISPLAYED, CHALLENGE_STARTED, CHALLENGE_PASS_25/50/75 (tutorial progress), SOLVED / FAILED,
// ENDCARD_SHOWN, CTA_CLICKED.
import { T_HOST, waitHost, mraidOf, mraidWhenReady, mraidOpen } from './base.js';

// studio tracking name -> AppLovin event (null = not sent)
export function AL_EVENT(name, data) {
  if (name === 'game_start') return 'DISPLAYED';
  if (name === 'first_interaction') return 'CHALLENGE_STARTED';
  if (name === 'tutorial_step' && data && data.of > 0) { const p = (data.index + 1) / data.of; return p >= 0.75 ? 'CHALLENGE_PASS_75' : p >= 0.5 ? 'CHALLENGE_PASS_50' : p >= 0.25 ? 'CHALLENGE_PASS_25' : null; }
  if (name === 'goal') return data && data.reason === 'Timeout' ? 'FAILED' : 'SOLVED';
  if (name === 'endcard') return 'ENDCARD_SHOWN';
  if (name === 'cta_click') return 'CTA_CLICKED';
  return null;
}

export default {
  id: 'applovin',
  whenReady(api) {
    const m = mraidOf(api.env);
    if (m) mraidWhenReady(api, m);
    else waitHost(api, () => !!mraidOf(api.env), T_HOST, () => mraidWhenReady(api, mraidOf(api.env)), () => api.resolve('standalone'));
  },
  track(api, name, data) {
    const al = api.env.ALPlayableAnalytics;
    if (!al || typeof al.trackEvent !== 'function') return false;
    const ev = AL_EVENT(name, data);
    if (!ev) return false;
    const sent = api.info.alSent || (api.info.alSent = []);
    if (sent.indexOf(ev) >= 0) return false; // each AppLovin event once per session
    sent.push(ev);
    al.trackEvent(ev);
    return true;
  },
  open(api, url) {
    return mraidOpen(mraidOf(api.env), url);
  },
};
