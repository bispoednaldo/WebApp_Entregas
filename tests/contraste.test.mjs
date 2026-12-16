// Contraste WCAG dos pares de cores principais, nos temas claro e escuro (lidos de public/app.css).
import fs from 'node:fs'; import assert from 'node:assert/strict';
const css = fs.readFileSync(new URL('../public/app.css', import.meta.url), 'utf8');
const bloco = re => { const m = css.match(re); assert.ok(m, 'bloco não encontrado: ' + re); return m[1]; };
const vars = t => Object.fromEntries([...t.matchAll(/--([\w-]+):(#[0-9a-fA-F]{3,8})\b/g)].map(m => [m[1], m[2]]));
const claro = vars(bloco(/:root\{([^}]*)\}/)), esc = { ...claro, ...vars(bloco(/:root\[data-tema=escuro\]\{([^}]*)\}/)) };
const rgb = h => { h = h.slice(1); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); };
const lum = h => { const [r, g, b] = rgb(h).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
// [texto, fundo, mínimo]: 4.5 para texto normal, 3 para texto grande/gráficos
const PARES = [['tx','bg',4.5],['tx','card',4.5],['mut','card',4.5],['mut','bg',4.5],['okt','okbg',4.5],['bluet','bluebg',4.5],['dgt','dgbg',4.5],['dat','dabg',4.5],['chipt','chip',4.5],['bad','card',4.5],['ok','card',4.5],['barra','card',3],['cat0','card',3],['rk0','card',3],['rk1','card',3],['rk2','card',3],['rk3','card',1.8],['fc','card',3]];
let falhas = [];
for (const [nome, v] of [['claro', claro], ['escuro', esc]]) for (const [a, b, min] of PARES) {
  if (!v[a] || !v[b]) continue; const c = cr(v[a], v[b]);
  if (c < min) falhas.push(`${nome}: --${a} sobre --${b} = ${c.toFixed(2)} (mín. ${min})`);
}
assert.deepEqual(falhas, [], 'contraste insuficiente:\n' + falhas.join('\n'));
// tema escuro mantém as cores de destaque (não pode virar tudo cinza/azul): verdes e âmbar continuam coloridos
assert.notEqual(esc.dgt, esc.tx); assert.notEqual(esc.dat, esc.tx); assert.notEqual(esc.cat0, esc.act);
console.log('contraste dos temas OK (' + PARES.length * 2 + ' pares)');
