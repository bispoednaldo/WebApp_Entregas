// Acusa seletores de classe que mudam de significado entre app.css e desk.css (o bug do .rt: a régua do desktop
// achatava a rota do formulário). Regra (a altura repetida dentro do mesmo arquivo é ignorada de propósito: media queries): uma classe "de base" definida em app.css não pode receber, em desk.css,
// propriedades de caixa (height, display, position, width, grid, flex) fora de um escopo (descendente de outra classe / atributo de layout).
import fs from 'node:fs'; import assert from 'node:assert/strict';
const rd = (f) => fs.readFileSync(new URL('../public/' + f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const regras = (css) => { const out = []; const re = /([^{}]+)\{([^{}]*)\}/g; let m; while ((m = re.exec(css))) out.push([m[1].trim(), m[2]]); return out; };
const BOX = /(^|;)\s*(height|min-height|max-height|width|display|position|grid-template-columns|flex-direction|overflow)\s*:/;
const app = regras(rd('app.css')), desk = regras(rd('desk.css'));
// seletor "solto": uma única classe, sem ancestral (ex.: ".rt{...}")
const solto = (s) => s.split(',').map((x) => x.trim()).filter((x) => /^\.[\w-]+$/.test(x)).map((x) => x.slice(1));
const emApp = new Set(); app.forEach(([s]) => s.split(',').forEach((x) => { const m = x.trim().match(/^\.([\w-]+)/); if (m) emApp.add(m[1]); }));
const COMPARTILHADAS = new Set(['cal', 'cd']); // calendário: definido em app.css (celular) e ajustado em desk.css de propósito
const ruins = [];
desk.forEach(([s, corpo]) => { if (!BOX.test(corpo)) return; solto(s).forEach((c) => { if (emApp.has(c) && !COMPARTILHADAS.has(c)) ruins.push(`.${c} (desk.css) colide com classe já usada em app.css`); }); });
assert.deepEqual(ruins, [], 'colisões de CSS:\n' + ruins.join('\n'));
console.log('CSS sem colisões de classes entre app.css e desk.css OK');
