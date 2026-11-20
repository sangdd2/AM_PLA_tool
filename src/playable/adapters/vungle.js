// vungle: the container is the parent window. The pre-script (profile markup) defines lcVungleDownload() and
// lcVungleComplete(), which hold the literal parent.postMessage('download','*') and parent.postMessage('complete','*')
// calls the Vungle verifier greps for. CTA = download (returns false when not framed, so the base opens the store
// URL); end = complete, sent once by the base's end().
export default {
  id: 'vungle',
  whenReady(api) {
    const framed = !!api.env.parent && api.env.parent !== api.env;
    api.resolve(framed ? 'sdk' : 'standalone');
  },
  open(api) {
    if (typeof api.env.lcVungleDownload === 'function') return !!api.env.lcVungleDownload();
    return false;
  },
  end(api) {
    if (typeof api.env.lcVungleComplete === 'function') api.env.lcVungleComplete();
  },
};
