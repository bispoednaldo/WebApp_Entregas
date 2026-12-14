// gera PDF/XLSX como motorista e como gestor a partir do app real (checa páginas e abas)
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
import { handle } from '../server/api.js';
import { novoD1 } from './d1shim.mjs';
import { criarEmissor } from './jwt.mjs';
const TEAM = 'e.cloudflareaccess.com', AUD = 'a', em = criarEmissor(TEAM, AUD);
const rf = globalThis.fetch; globalThis.fetch = async (u, ...r) => String(u).includes('certs') ? new Response(JSON.stringify(em.jwks)) : rf(u, ...r);
const env = { DB: novoD1(new URL('../schema.sql', import.meta.url).pathname), TEAM_DOMAIN: TEAM, POLICY_AUD: AUD, GESTOR_INICIAL: 'g@x.com' };
const call = async (email, m, p, b) => (await handle(new Request('https://a.com' + p, { method: m, headers: { 'x-app': '1', 'cf-access-jwt-assertion': em.emitir(email) }, body: b ? JSON.stringify(b) : undefined }), env)).json();
await call('g@x.com', 'PUT', '/api/config', { empresas: [{ id: 'ea', nome: 'Alfa', un: 4.5 }, { id: 'eb', nome: 'Beta', un: 5 }] });
const j = (await call('g@x.com', 'POST', '/api/usuarios', { email: 'j@x.com', nome: 'João', motorista: true, emps: ['ea', 'eb'] })).id;
for (let d = 1; d <= 20; d++) await call('j@x.com', 'PUT', `/api/dias/${j}/2026-12-${String(d).padStart(2, '0')}`, { rotas: [{ emp: d % 2 ? 'ea' : 'eb', un: 4.5, ent: 60 + d, fal: 2, ini: '08:00', fim: '13:00' }], gan: (60 + d) * 4.5, desp: [{ cat: 'Combustível', val: 30 }] });
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replace('<script src="lib/calc.js"></script>', () => '<script>' + fs.readFileSync(new URL('../public/lib/calc.js', import.meta.url), 'utf8') + '</script>').replace(/<script src=[^>]*><\/script>/g, '');
for (const email of ['g@x.com', 'j@x.com']) {
  const saidas = [];
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://app.exemplo.com/', pretendToBeVisual: true, beforeParse(w) {
    w.fetch = async (url, o = {}) => { const r = await handle(new Request('https://app.exemplo.com' + url, { method: o.method || 'GET', headers: { ...(o.headers || {}), 'cf-access-jwt-assertion': em.emitir(email) }, body: o.body }), env); return { type: 'basic', status: r.status, ok: r.ok, headers: r.headers, json: () => r.json() } };
    w.URL.createObjectURL = (b) => { saidas.push(b); return 'blob:x' }; w.URL.revokeObjectURL = () => {}; w.scrollTo = () => {};
    w.HTMLAnchorElement.prototype.click = function () { saidas.push(this.download) };
  } });
  const w = dom.window, d = w.document; const add = (s) => { const x = d.createElement('script'); x.textContent = s; d.body.appendChild(x) };
  add(fs.readFileSync(new URL('../public/lib/jspdf.umd.min.js', import.meta.url).pathname, 'utf8')); add(fs.readFileSync(new URL('../public/lib/xlsx.full.min.js', import.meta.url).pathname, 'utf8'));
  await new Promise((r) => setTimeout(r, 200));
  add(`relMonth='2026-12';relTipo='m';relEsc='g';`);
  d.querySelector('#menu [data-v=rel]').click();
  d.querySelector('[data-r=pdf]').click(); await new Promise((r) => setTimeout(r, 300));
  d.querySelector('[data-r=xls]').click(); await new Promise((r) => setTimeout(r, 300));
  console.log(email, 'arquivos gerados:', saidas.filter((x) => typeof x === 'string'), '| msg:', d.querySelector('#rmsg').textContent.slice(0, 80));
  assert.ok(saidas.some((x) => /\.pdf$/.test(x))); assert.ok(saidas.some((x) => /\.xlsx$/.test(x)));
}
console.log('relatórios OK nos dois perfis');
process.exit(0);
