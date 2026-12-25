// Full screen on phones and tablets. Browsers only allow it from a tap, so
// it's asked for when Play is tapped, and again on the next tap after you
// come back to the game from another app. Settings can turn it off.
const doc = document;
const root = doc.documentElement;

export const fsSupported = () => !!(root.requestFullscreen || root.webkitRequestFullscreen);
export const isFullscreen = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement);
// already running as an installed app with no browser bar
export const standalone = () => matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;

export function enterFullscreen() {
  if (isFullscreen() || standalone() || !fsSupported()) return;
  try {
    const p = root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen();
    if (p && p.catch) p.catch(() => {});
  } catch (e) {
    /* not allowed here; the game carries on in the browser */
  }
}

export function exitFullscreen() {
  if (!isFullscreen()) return;
  try {
    const p = doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen();
    if (p && p.catch) p.catch(() => {});
  } catch (e) {
    /* ignore */
  }
}

// after switching apps the phone drops full screen; ask again on the next tap
export function keepFullscreen(wanted) {
  let pending = false;
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'visible' && wanted() && !isFullscreen()) pending = true;
  });
  const retry = () => {
    if (!pending) return;
    pending = false;
    if (wanted()) enterFullscreen();
  };
  window.addEventListener('pointerup', retry, true);
  window.addEventListener('touchend', retry, true);
}
