// Régression des améliorations graphiques : anticrénelage, filtrage
// anisotrope, occlusion ambiante renforcée, saturation, aube/crépuscule,
// halos, reflets d'eau et vignette. Vérifie aussi l'équilibre des shaders.
const fs = require('fs');
const assert = require('assert');

const html = fs.readFileSync('blocraft.html', 'utf8');

/* ---------- contexte WebGL : anticrénelage activé ---------- */
assert(
  /getContext\('webgl2',\s*\{[^}]*antialias:\s*true/.test(html),
  'le contexte WebGL2 doit être créé avec antialias: true'
);

/* ---------- atlas : filtrage anisotrope avec repli propre ---------- */
assert(html.includes("gl.getExtension('EXT_texture_filter_anisotropic')"),
  'le filtrage anisotrope doit être demandé à l’initialisation de l’atlas');
assert(/TEXTURE_MAX_ANISOTROPY_EXT,\s*Math\.min\(4,\s*maxAniso\)/.test(html),
  'l’anisotropie est plafonnée à 4× et appliquée à la texture atlas');

/* ---------- occlusion ambiante renforcée (coins plus profonds) ---------- */
assert(html.includes('mix(0.40, 1.0, aAO)'),
  'la courbe d’occlusion ambiante doit descendre à 0.40');

/* ---------- saturation du terrain ---------- */
assert(/float lum = dot\(col, vec3\(0\.299, 0\.587, 0\.114\)\);\s*col = clamp\(mix\(vec3\(lum\), col, 1\.13\), 0\.0, 1\.0\);/.test(html),
  'le shader du terrain doit booster légèrement la saturation avant le brouillard');

/* ---------- ciel : aube/crépuscule réservés au monde normal ---------- */
assert(html.includes('float duskK = clamp(1.0 - abs(uSunDir.y) * 3.4, 0.0, 1.0);'),
  'la bande d’aube/crépuscule doit suivre la hauteur du soleil');
assert(/if \(uDim < 0\.5 && duskK > 0\.001\)/.test(html),
  'l’aube/crépuscule ne s’applique qu’au monde normal (pas au Nether ni à l’End)');

/* ---------- halos soleil / lune ---------- */
assert(/pow\(max\(sunDot, 0\.0\), 260\.0\)/.test(html), 'halo du soleil manquant');
assert(/pow\(max\(moonDot, 0\.0\), 420\.0\)/.test(html), 'halo de la lune manquant');

/* ---------- eau : reflets plus présents ---------- */
assert(/glint \* 0\.5;/.test(html), 'le reflet du soleil sur l’eau doit être renforcé');
assert(/fres \* 0\.56/.test(html), 'la réflexion de Fresnel de l’eau doit être accentuée');

/* ---------- vignette cinématique ---------- */
assert(html.includes('id="vignette"') && /#vignette\{[^}]*radial-gradient/.test(html),
  'la vignette cinématique doit être présente et stylée');
assert(/#vignette\{[^}]*pointer-events:none/.test(html),
  'la vignette ne doit jamais intercepter les clics');

/* ---------- tous les shaders gardent accolades et parenthèses équilibrées ---------- */
const re = /const\s+(MESH_VS|MESH_FS|WATER_VS|WATER_FS|SKY_VS|SKY_FS|SEL_VS|SEL_FS|CRACK_VS|CRACK_FS)\s*=\s*`([\s\S]*?)`;/g;
let m, count = 0;
while ((m = re.exec(html))) {
  count++;
  const src = m[2];
  const diff = (a, b) => src.split(a).length - src.split(b).length;
  assert.equal(diff('{', '}'), 0, m[1] + ' : accolades déséquilibrées');
  assert.equal(diff('(', ')'), 0, m[1] + ' : parenthèses déséquilibrées');
}
assert.equal(count, 10, 'les dix shaders doivent être trouvés');

console.log('OK : anticrénelage, anisotropie, AO renforcée, saturation, aube/crépuscule, halos, eau, vignette et shaders équilibrés.');
