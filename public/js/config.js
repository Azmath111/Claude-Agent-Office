import { PROP, OUTFIT } from './personas.js';
import { applyBrand, LOGO } from './brand.js';

// Client settings from /config.json; every key is optional and the defaults suit any repo.
export const CONF = { lab: /^(uat|qa)-/, sections: new Map() };

export async function loadConfig() {
  let c = {};
  try { const r = await fetch('/config.json', { cache: 'no-store' }); if (r.ok) c = await r.json(); } catch {}
  applyBrand(c.brand);
  paintMark();
  for (const [type, p] of Object.entries(c.personas || {})) {
    if (p && p.prop) PROP[type] = p.prop;
    if (p && p.outfit) OUTFIT[type] = p.outfit;
  }
  try { if (c.labTypes) CONF.lab = new RegExp(c.labTypes); } catch {}
  for (const [id, re] of Object.entries(c.sections || {})) { try { CONF.sections.set(id, re ? new RegExp(re, 'i') : null); } catch {} }
}

// Header mark drawn from the same logo layers as the reception plaque (tile, then mark and accent scaled into it).
function paintMark() {
  const m = document.getElementById('mark');
  if (!m) return;
  const q = (s) => String(s).replace(/["<>&]/g, '');
  const [tile, ...rest] = LOGO;
  m.innerHTML = `<path fill="${q(tile[0])}" d="${q(tile[1])}"/><g transform="translate(159.0144 88.5374) scale(0.720102)">${rest.map(([c, d]) => `<path fill="${q(c)}" d="${q(d)}"/>`).join('')}</g>`;
}
