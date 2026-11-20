// luna: Luna SDK (best effort, unverified against a Luna host). LifeCycle.ready() when present, CTA is
// Luna.Unity.Playable.InstallFullGame() when present, otherwise the base fallback. Kept from the earlier adapter set.
export default {
  id: 'luna',
  whenReady(api) {
    const lc = api.safe('luna-lc', () => api.env.Luna && api.env.Luna.Unity && api.env.Luna.Unity.LifeCycle, null);
    if (lc && typeof lc.ready === 'function') api.safe('luna-ready', () => lc.ready());
    api.resolve(lc ? 'sdk' : 'standalone');
  },
  open(api) {
    const p = api.safe('luna-p', () => api.env.Luna && api.env.Luna.Unity && api.env.Luna.Unity.Playable, null);
    if (p && typeof p.InstallFullGame === 'function') {
      p.InstallFullGame();
      return true;
    }
    return false;
  },
};
