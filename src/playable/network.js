// Network glue for the playable (CONTRACTS §6). The adapters now live in src/playable/adapters/ (NETCORE, docs/NETWORKS.md);
// this module keeps the three original labels (generic, mraid, luna) that the sample tools read, and the store URL helper.
// No DOM access at import time.

export const NETWORK_PROFILES = {
  generic: {
    label: 'Generic (window.open)',
    verified: 'n/a: plain browser, no SDK',
    notes: 'Opens the store URL in a new window.',
  },
  mraid: {
    label: 'MRAID 2 (mraid.open)',
    verified: 'spec only: not run against a real MRAID host',
    notes: 'Waits for mraid "ready" when the host provides mraid; pauses on viewableChange; falls back to window.open without mraid.',
  },
  luna: {
    label: 'Luna (InstallFullGame)',
    verified: 'unverified: Luna call names not checked against a Luna host (flag)',
    notes: 'Best effort: Luna.Unity.Playable.InstallFullGame() when present, otherwise window.open.',
  },
};

export const NETWORK_IDS = Object.keys(NETWORK_PROFILES);

export { storeUrl } from './adapters/base.js';
