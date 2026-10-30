// Reception wall plaque: [colour, SVG path] layers in a 1024 box (tile, then mark and accent). Config brand.logo replaces it.
export let LOGO = [
  ['#C96442', 'M143.36 0H880.64A143.36 143.36 0 0 1 1024 143.36V880.64A143.36 143.36 0 0 1 880.64 1024H143.36A143.36 143.36 0 0 1 0 880.64V143.36A143.36 143.36 0 0 1 143.36 0Z'],
  ['#FFFFFF', 'M512 112A400 400 0 1 1 511.9 112ZM512 272A240 240 0 1 0 512.1 272Z'],
  ['#F4D9CF', 'M512 432A80 80 0 1 1 511.9 432Z'],
];
export let PRODUCT = 'Claude Agent Office';
export function applyBrand(b) {
  if (b && typeof b.product === 'string' && b.product.trim()) PRODUCT = b.product.trim();
  if (b && Array.isArray(b.logo) && b.logo.length >= 3) LOGO = b.logo;
}
