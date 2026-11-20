// generic: plain browser, no SDK. Standalone at once; CTA is window.open (the base fallback). The only profile where
// automatic CTA sources are allowed (POLICY.generic.autoRedirect).

export default {
  id: 'generic',
  docVisibility: true,
  whenReady(api) {
    api.resolve('standalone');
  },
  open() {
    return false;
  },
};
