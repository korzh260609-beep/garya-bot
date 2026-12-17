'use strict';
if ('serviceWorker' in navigator && window.isSecureContext && /^https?:$/.test(location.protocol)) {
  const register = () => navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
    .catch(error => console.warn('IRON DUEL: offline setup failed', error));
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
