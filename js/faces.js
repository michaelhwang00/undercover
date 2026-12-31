/* Ba nhân vật và biểu tượng */
const FACE = '<circle cx="50" cy="60" r="27" fill="#FFD9B0" stroke="#24102E" stroke-width="4"/>';
const CH = {
  civ: FACE + '<circle cx="41" cy="62" r="3" fill="#24102E"/><circle cx="59" cy="62" r="3" fill="#24102E"/><path d="M42 72Q50 79 58 72" fill="none" stroke="#24102E" stroke-width="4" stroke-linecap="round"/><path d="M6 47Q50 -8 94 47Q50 58 6 47Z" fill="#F3C64B" stroke="#24102E" stroke-width="4" stroke-linejoin="round"/><path d="M50 14L34 49M50 14L66 49" stroke="#24102E" stroke-width="2.500"/>',
  spy: FACE + '<path d="M24 54H76L72 68Q62 74 53 64H47Q38 74 28 68Z" fill="#24102E"/><path d="M42 77H58" stroke="#24102E" stroke-width="4" stroke-linecap="round"/><path d="M22 44Q24 20 50 24Q76 20 78 44Q50 34 22 44Z" fill="#E4322B" stroke="#24102E" stroke-width="4" stroke-linejoin="round"/>',
  hat: FACE + '<circle cx="41" cy="60" r="5" fill="#fff" stroke="#24102E" stroke-width="3"/><circle cx="59" cy="60" r="5" fill="#fff" stroke="#24102E" stroke-width="3"/><circle cx="50" cy="75" r="4" fill="#24102E"/><path d="M27 42L31 12Q50 4 69 12L73 42Z" fill="#fff" stroke="#24102E" stroke-width="4" stroke-linejoin="round"/><path d="M28 34H72" stroke="#24102E" stroke-width="7"/><path d="M10 43H90" stroke="#24102E" stroke-width="13" stroke-linecap="round"/><path d="M11 43H89" stroke="#fff" stroke-width="6" stroke-linecap="round"/>'
};
export const face = (r) => '<svg class="face" viewBox="0 0 100 92" aria-hidden="true">' + CH[r] + '</svg>';

const S = 'fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"';
const ICO = {
  book: '<path d="M24 12Q16 6 5 9V39Q16 36 24 42Q32 36 43 39V9Q32 6 24 12V42" ' + S + '/>',
  menu: '<path d="M8 13H40M8 24H40M8 35H40" ' + S + '/>',
  close: '<path d="M11 11L37 37M37 11L11 37" ' + S + '/>'
};
export const ico = (n) => '<svg class="ico" viewBox="0 0 48 48" aria-hidden="true">' + ICO[n] + '</svg>';
