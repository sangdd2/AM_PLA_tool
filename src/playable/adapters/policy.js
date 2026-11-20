// Network runtime policy (NETCORE, docs/NETWORKS.md). Single source for the runtime adapters and for the exporter's
// profiles (src/export/networks/profiles.js copies these into profile.rules). Pure data, ES2019, no DOM.
//   autoRedirect      automatic CTA sources (auto, timer, interactions, end, forced, redirect) may open the store
//   noDomBeforeReady  the playable must not touch the DOM until the host's ready event (AppLovin)
//   awaitViewable     the first start waits for the host to report the ad viewable (Unity mraid, bounded 4 s)
export const POLICY = {
  generic: { autoRedirect: true, noDomBeforeReady: false, awaitViewable: false },
  mraid: { autoRedirect: false, noDomBeforeReady: false, awaitViewable: false },
  luna: { autoRedirect: false, noDomBeforeReady: false, awaitViewable: false },
  google: { autoRedirect: false, noDomBeforeReady: false, awaitViewable: false },
  mintegral: { autoRedirect: false, noDomBeforeReady: false, awaitViewable: false },
  mintegral_zip: { autoRedirect: false, noDomBeforeReady: false, awaitViewable: false },
  applovin: { autoRedirect: false, noDomBeforeReady: true, awaitViewable: false },
  facebook: { autoRedirect: false, noDomBeforeReady: false, awaitViewable: false },
  ironsource: { autoRedirect: false, noDomBeforeReady: false, awaitViewable: false },
  moloco: { autoRedirect: false, noDomBeforeReady: false, awaitViewable: false },
  tiktok: { autoRedirect: false, noDomBeforeReady: false, awaitViewable: false },
  unity: { autoRedirect: false, noDomBeforeReady: false, awaitViewable: true },
  vungle: { autoRedirect: false, noDomBeforeReady: false, awaitViewable: false },
};

// Sources that are not a user tap. Refused where autoRedirect is false.
export const AUTO_SOURCES = ['auto', 'timer', 'interactions', 'end', 'forced', 'redirect'];

// Adapter id for each profile id (mintegral_zip shares the mintegral strategy).
export const STRATEGY_OF = {
  generic: 'generic', mraid: 'mraid', luna: 'luna', google: 'google', mintegral: 'mintegral', mintegral_zip: 'mintegral',
  applovin: 'applovin', facebook: 'facebook', ironsource: 'ironsource', moloco: 'moloco', tiktok: 'tiktok', unity: 'unity', vungle: 'vungle',
};
