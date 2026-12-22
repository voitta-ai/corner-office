// What this browser keeps for the page: what you chose last time.
export function kept(key) {
  let retval = null;
  try {
    retval = localStorage.getItem(key);
  } catch {
    // A browser that keeps nothing for a page starts with the loft each time, and with the boss at the desk.
  }
  return retval;
}

// Which look the office has: our brick loft, or the pixel art of openclaw-office in one of its styles. It is read before
// anything is built, so another choice loads the page again.
export const styleName = ['cyberpunk', 'minimalist', 'cozy', 'corporate'].find((name) => name === kept('look'));
export const isPixelArt = Boolean(styleName);
document.documentElement.dataset.look = isPixelArt ? 'pixels' : 'loft';
document.documentElement.dataset.style = styleName ?? '';
