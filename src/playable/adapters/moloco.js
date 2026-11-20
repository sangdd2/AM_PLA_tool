// moloco: the same CTA and lifecycle as the Meta container (FbPlayableAd.onCTAClick). Moloco's rules (forbidden strings,
// no automatic redirects) are enforced by the exporter's profile, not here.
import facebook from './facebook.js';

export default Object.assign({}, facebook, { id: 'moloco' });
