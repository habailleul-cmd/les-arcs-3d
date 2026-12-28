import { esc, icon } from './util.js';
import { map } from './map.js';
import { card, closeCard, el, addTab } from './main.js';
// Lecteurs officiels, tels qu'intégrés par lesarcs.com. Positions placées à la main d'après la description officielle.
const site = 'https://www.lesarcs.com/fr/', player = s => 'https://app.webcam-hd.com/lesarcs/' + s;
const yt = id => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1`;
export const CAMS = [
  { n: 'Arc 2000', live: 1, alt: 2000, p: [6.8292, 45.5712], src: yt('B0vZX9GnpxI'), url: site + 'livecams/livecam-arc-2000' },
  { n: 'Vagère – Arc 1800', live: 1, alt: 1800, p: [6.7797, 45.5736], src: yt('SXXHa5SoAHo'), url: site + 'livecams/livecam-vagere' },
  { n: 'Varet – terrasse panoramique', live: 1, alt: 2700, p: [6.8362, 45.5552], src: yt('BuB981VNriE'), url: site + 'livecams/livecam-varet' },
  { n: 'Aiguille Rouge', alt: 3226, p: [6.849, 45.552], src: player('aiguille-rouge'), url: site + 'webcams/aiguille-rouge' },
  { n: 'Varet', alt: 2679, p: [6.8353, 45.5542], src: player('varet'), url: site + 'webcams/varet' },
  { n: 'Arpette', alt: 2400, p: [6.8112, 45.5722], src: player('arpette'), url: site + 'webcams/arpette' },
  { n: 'Arcabulle – col de la Chal', alt: 2400, p: [6.8112, 45.5513], src: player('arcabulle'), url: site + 'webcams/arcabulle' },
  { n: 'Grizzly', alt: 2287, p: [6.7922, 45.5481], src: player('grizzly'), url: site + 'webcams/grizzly' },
  { n: 'Snowpark', alt: 2155, p: [6.804, 45.5767], src: player('snowpark'), url: site + 'webcams/snowpark' },
  { n: 'Vanoise Express', alt: 1600, p: [6.7632, 45.5511], src: player('vanoise-express'), url: site + 'webcams/vanoise-express' }
];
function open(c) {
  const box = card(`<h2>${esc(c.n)}</h2><div class="mut">${c.live ? 'Vidéo en direct' : 'Panorama HD, actualisé régulièrement'} · ${c.alt.toLocaleString('fr-FR')} m</div>
    <iframe class="player" src="${c.src}" title="Webcam ${esc(c.n)}" allow="autoplay; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
    <p class="small mut">Image : Les Arcs. Emplacement approximatif. <a href="${c.url}" target="_blank" rel="noopener">Ouvrir la page officielle</a> si l'image ne s'affiche pas.</p>`, true);
  return box;
}
export async function init(app) {
  const marks = CAMS.map(c => {
    const b = document.createElement('button'); b.className = 'cam'; b.title = 'Webcam ' + c.n; b.setAttribute('aria-label', b.title); b.innerHTML = icon('cam');
    b.onclick = e => { e.stopPropagation(); open(c); };
    return new maplibregl.Marker({ element: b, opacityWhenCovered: '0.35' }).setLngLat(c.p).addTo(map);
  });
  const v = el(`<h2>Webcams officielles</h2><ul class="list">${CAMS.map((c, i) => `<li><button class="name" data-c="${i}">${esc(c.n)}<small>${c.live ? 'Vidéo en direct' : 'Panorama HD'} · ${c.alt.toLocaleString('fr-FR')} m</small></button></li>`).join('')}</ul>
    <label><input type="checkbox" checked id="cams-on"> Afficher les caméras sur la carte</label>`);
  addTab('cams', 'Webcams', 'cam', v);
  v.onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; const c = CAMS[b.dataset.c]; open(c); map.easeTo({ center: c.p, zoom: Math.max(map.getZoom(), 14), duration: 1500 }); };
  v.querySelector('#cams-on').onchange = e => marks.forEach(m => m.getElement().hidden = !e.target.checked);
  app.webcams = { CAMS, open, closeCard };
}
