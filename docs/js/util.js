export const url = p => new URL('../' + p, import.meta.url).href;
export const mobile = () => innerWidth <= 760;
export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('arcs3d.' + k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem('arcs3d.' + k, JSON.stringify(v)); }
};
const KX = 111320 * Math.cos(45.55 * Math.PI / 180), KY = 111132;
export const dist = (a, b) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY);
export const km = m => m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km';
export const alt = m => Math.round(m).toLocaleString('fr-FR') + ' m';
export const dur = s => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
export const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, ' ');
export const LIFT = { chair_lift: 'Télésiège', gondola: 'Télécabine', cable_car: 'Téléphérique', funicular: 'Funiculaire', platter: 'Téléski', 't-bar': 'Téléski', drag_lift: 'Téléski', rope_tow: 'Fil neige', magic_carpet: 'Tapis roulant' };
export const COLORS = { verte: '#1f9d55', bleue: '#1f6fe0', rouge: '#dc2f35', noire: '#15181c' };
export const DIFF = { verte: 'Piste verte', bleue: 'Piste bleue', rouge: 'Piste rouge', noire: 'Piste noire', liaison: 'Liaison', snowpark: 'Snowpark', inconnue: 'Piste non classée', horspiste: 'Itinéraire hors-piste' };
export const kind = i => i.kind === 'piste' ? DIFF[i.d] : LIFT[i.type] || 'Remontée';
export const title = i => i.name || kind(i) + ' sans nom';
export const dot = i => `<span class="dot ${i.kind === 'piste' ? i.d : 'lift'}"></span>`;
let tt;
export function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3500); }
const P = {
  search: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="m15.500 15.500 5 5"/>', layers: '<path d="m12 3 9 5-9 5-9-5zM3 12.500l9 5 9-5M3 17l9 5 9-5"/>', fork: '<path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3M18 21V3c-3 1.500-4 6-4 10h4"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="17.500" cy="16" r="2.500"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', compass: '<path d="M12 3 16 12H8z" fill="#ff3b30" stroke="none"/><path d="M12 21 8 12h8z" fill="currentColor" stroke="none" opacity=".45"/>',
  frame: '<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/>', next: '<path d="m9 5 7 7-7 7"/>',
  map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15"/>', route: '<circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="5" r="2.5"/><path d="M8.500 19H16a3.500 3.500 0 0 0 0-7H8a3.500 3.500 0 0 1 0-7h7.500"/>',
  cam: '<rect x="2" y="6" width="13" height="12" rx="2"/><path d="m15 11 7-4v10l-7-4"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.400 1.400M17.600 17.600 19 19M19 5l-1.400 1.400M6.400 17.600 5 19"/>',
  cloud: '<path d="M7 18a4.500 4.500 0 0 1-.500-9A6 6 0 0 1 18 10.500a3.800 3.800 0 0 1-.500 7.500zM9 21v.1M13 21v.1"/>',
  day: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4M16 3v4M4 10h16M9 15l2 2 4-4"/>', star: '<path d="m12 3 2.700 5.700 6.300.8-4.600 4.300 1.200 6.200-5.600-3-5.600 3 1.200-6.200L3 9.500l6.300-.8z"/>',
  moon: '<path d="M20 14A8.500 8.500 0 0 1 10 4a8.500 8.500 0 1 0 10 10z"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', fold: '<path d="m6 15 6-6 6 6"/>', up: '<path d="m6 15 6-6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
  gps: '<path d="M21 3 3 10.500l7.500 3L13.500 21z"/>',
  target: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>', swap: '<path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3"/>'
};
export const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
