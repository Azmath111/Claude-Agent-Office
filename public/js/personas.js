// Defaults for common agent types; config personas adds or overrides per type. Unknown types get a hashed outfit.
export const PROP = {
  main: 'tophat', owner: 'lanyard', 'general-purpose': 'cap', Explore: 'glasses', Plan: 'bun', 'backend-dev': 'headphones',
  'frontend-dev': 'glasses', 'test-engineer': 'cap', 'code-reviewer': 'tie', 'security-reviewer': 'shades', 'ux-designer': 'beret',
  'devops-engineer': 'goggles', 'docs-writer': 'quill',
};
export const propOf = (type) => PROP[type] || 'none';
export const OUTFIT = {
  main: 'men_Suit', 'general-purpose': 'men_Casual', Explore: 'women_Casual', Plan: 'women_Formal', 'backend-dev': 'men_Casual',
  'frontend-dev': 'women_Casual', 'test-engineer': 'men_Casual2', 'code-reviewer': 'men_Suit', 'security-reviewer': 'men_Punk',
  'ux-designer': 'women_Punk', 'devops-engineer': 'women_Worker', 'docs-writer': 'women_Formal',
};
const POOL = ['men_Casual', 'women_Casual', 'men_Casual2', 'women_Formal', 'men_Suit', 'women_Suit'];
export function outfitOf(type) {
  if (OUTFIT[type]) return OUTFIT[type];
  let h = 0; for (const c of String(type || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return POOL[h % POOL.length];
}

const S = 'fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"';
const F = 'fill="currentColor"';
const GLYPH = {
  tophat: `<path ${F} d="M8.6 1.2h6.8v4.6H8.6z"/><path ${S} d="M6.4 6.2h11.2"/>`,
  headphones: `<path ${S} d="M7.6 8.6a4.4 4.4 0 0 1 8.8 0"/><path ${F} d="M6.6 7.8h2v3h-2zM15.4 7.8h2v3h-2z"/>`,
  glasses: `<circle ${S} cx="10.2" cy="8.4" r="1.5"/><circle ${S} cx="13.8" cy="8.4" r="1.5"/>`,
  beanie: `<path ${F} d="M7.9 7.2a4.1 4.1 0 0 1 8.2 0z"/><circle ${F} cx="12" cy="2.6" r="1"/>`,
  visor: `<path ${S} stroke-width="2" d="M7.6 5.8h8.8l2.4 1.4"/>`,
  cap: `<path ${F} d="M8.2 6.6a3.8 3.8 0 0 1 7.6 0z"/><path ${S} stroke-width="1.8" d="M15.4 6.6h3.4"/>`,
  tie: `<path ${F} d="M11.2 13.4h1.6l.6 1.2-1 5.2h-.8l-1-5.2z"/>`,
  bowtie: `<path ${F} d="M9 13.2l3 1.4-3 1.4zM15 13.2l-3 1.4 3 1.4z"/>`,
  beret: `<ellipse ${F} cx="11.2" cy="4.6" rx="4.8" ry="1.5" transform="rotate(-12 11.2 4.6)"/>`,
  bun: `<circle ${F} cx="12" cy="3" r="1.7"/>`,
  quill: `<path ${S} d="M15.4 2.4l2.4 5.6"/>`,
  leaf: `<path ${F} d="M12 4.6c.6-2.4 2.8-3.4 4.6-2.8-.6 2-2.4 3-4.6 2.8z"/>`,
  badge: `<rect ${F} x="10.6" y="15" width="2.8" height="3.4" rx=".4"/>`,
  headset: `<path ${S} d="M7.6 8.6a4.4 4.4 0 0 1 8.8 0M16.4 9.4c0 2.4-1.4 3.2-3 3.2"/>`,
  pencil: `<path ${S} stroke-width="1.8" d="M16.8 3.6l-2 5.2"/>`,
  headband: `<path ${S} stroke-width="2" d="M8 6.4h8"/>`,
  bowler: `<path ${F} d="M8.8 6.2a3.2 3 0 0 1 6.4 0z"/><path ${S} d="M7.4 6.4h9.2"/>`,
  crown: `<path ${F} d="M8 6.6l.6-3.6 1.8 1.8L12 2.4l1.6 2.4 1.8-1.8.6 3.6z"/>`,
  shades: `<rect ${F} x="8.4" y="7.4" width="7.2" height="2" rx=".8"/>`,
  hood: `<path ${S} d="M7 11.4a5 5.8 0 0 1 10 0"/>`,
  hardhat: `<path ${F} d="M7.6 7a4.4 4 0 0 1 8.8 0z"/><path ${S} d="M6.4 7.2h11.2"/>`,
  goggles: `<rect ${F} x="8.2" y="6.6" width="3.2" height="2.2" rx=".8"/><rect ${F} x="12.6" y="6.6" width="3.2" height="2.2" rx=".8"/>`,
  lanyard: `<path ${S} d="M9.4 12.6l2.6 4 2.6-4"/><rect ${F} x="10.6" y="16.2" width="2.8" height="3" rx=".5"/>`,
  none: '',
};
const PAWN = `<circle ${S} cx="12" cy="8.4" r="3.4"/><path ${S} d="M7.2 21c0-4.4 2-7.2 4.8-7.2s4.8 2.8 4.8 7.2z"/>`;
const SESSION = `<rect ${S} x="3.5" y="5" width="17" height="14" rx="2"/><path ${S} d="M7.5 10l2.6 2.2-2.6 2.2M12.4 15h4"/>`;
export function glyph(type, cls = 'sig') {
  if (type === 'session') return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${SESSION}</svg>`;
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${PAWN}${GLYPH[propOf(type)] || ''}</svg>`;
}
export const nameOf = (a) => (a.kind === 'owner' ? 'Owner' : a.kind === 'gf' ? 'Girlfriend' : a.kind === 'main' ? 'orchestrator' : a.agentType === 'workflow-subagent' ? a.description || 'workflow agent' : a.agentType || 'agent');
