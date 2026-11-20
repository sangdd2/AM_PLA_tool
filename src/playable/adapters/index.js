// Adapter registry (NETCORE, docs/NETWORKS.md). createNetworkAdapter(profileId, {env}) returns the shared base wrapped
// around that network's strategy. Imported by src/playable/main.js (runtime bundle) and by the node tests.
import generic from './generic.js';
import mraid from './mraid.js';
import luna from './luna.js';
import google from './google.js';
import mintegral from './mintegral.js';
import applovin from './applovin.js';
import facebook from './facebook.js';
import moloco from './moloco.js';
import ironsource from './ironsource.js';
import tiktok from './tiktok.js';
import unity from './unity.js';
import vungle from './vungle.js';
import { createAdapter, storeUrl } from './base.js';
import { STRATEGY_OF } from './policy.js';

export const STRATEGIES = { generic, mraid, luna, google, mintegral, applovin, facebook, moloco, ironsource, tiktok, unity, vungle };

export function createNetworkAdapter(id, opts) {
  const key = STRATEGY_OF[id] || 'generic';
  return createAdapter(id, STRATEGIES[key] || generic, opts);
}

export { storeUrl };
