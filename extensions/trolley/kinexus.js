const VERSION = '1.2.0';
const root = document.documentElement;

// Marker the app can read synchronously. React can strip it while it takes over the page, so put it back.
const mark = () => {
  if (root.dataset.kinexusTrolley !== VERSION) root.dataset.kinexusTrolley = VERSION;
};
mark();
new MutationObserver(mark).observe(root, { attributes: true, attributeFilter: ['data-kinexus-trolley'] });

// Two-way check: the app posts a ping, the extension answers.
window.addEventListener('message', (event) => {
  if (event.source !== window || event.data?.type !== 'kinexus-trolley-ping') return;
  mark();
  window.postMessage({ type: 'kinexus-trolley-pong', version: VERSION }, location.origin);
});
window.postMessage({ type: 'kinexus-trolley-pong', version: VERSION }, location.origin);
