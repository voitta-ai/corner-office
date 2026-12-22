// Which look the office has: our brick loft, or the pixel art of openclaw-office in one of its styles. It is read before
// anything is built, so another choice loads the page again.
let saved = null;
try {
  saved = localStorage.getItem('look');
} catch {
  // A browser that keeps nothing for a page shows the loft.
}

export const styleName = ['cyberpunk', 'minimalist', 'cozy', 'corporate'].find((name) => name === saved);
export const isPixelArt = Boolean(styleName);
document.documentElement.dataset.look = isPixelArt ? 'pixels' : 'loft';
document.documentElement.dataset.style = styleName ?? '';
