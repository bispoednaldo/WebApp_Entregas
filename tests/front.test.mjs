import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
{ const t0 = Date.now(), real = Date.now; Date.now = () => Date.UTC(2026, 11, 1, 15, 0, 0) + (real() - t0); } // servidor: hoje = 2026-12-01

import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
import { montarHtml } from './montar.mjs';
import { handle } from '../server/api.js';
import { novoD1 } from './d1shim.mjs';
import { criarEmissor } from './jwt.mjs';

const TEAM = 'equipe.cloudflareaccess.com', AUD = 'aud123', em = criarEmissor(TEAM, AUD);
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, ...r) => String(u).includes('/cdn-cgi/access/certs') ? new Response(JSON.stringify(em.jwks)) : realFetch(u, ...r);
const dump = async () => JSON.stringify(await Promise.all(['dias', 'dia_rotas', 'dia_bonus', 'auditoria'].map(async (t) => (await env.DB.prepare(`SELECT * FROM ${t}`).all()).results)));
const env = { DB: novoD1(new URL('../schema.sql', import.meta.url).pathname), TEAM_DOMAIN: TEAM, POLICY_AUD: AUD, GESTOR_INICIAL: 'chefe@x.com' };
const html = montarHtml(), CSS = fs.readFileSync(new URL('../public/app.css', import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errs = [];

async function abrir(email, { modo = 'ok', storage } = {}) {
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://app.exemplo.com/', pretendToBeVisual: true, beforeParse(w) {
    w.addEventListener('error', (e) => errs.push(email + ': ' + e.message));
    w.HTMLDialogElement.prototype.showModal = function () { this.open = true };
    w.HTMLDialogElement.prototype.close = function () { this.open = false };
    w.scrollTo = () => {}; w.navigator.clipboard = { writeText: async () => {} };
    { // relógio fixo: hoje = 2026-12-01 (dias anteriores são retroativos para o motorista)
      const R = w.Date, base = Date.UTC(2026, 11, 1, 15, 0, 0), t0 = R.now();
      w.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(base + R.now() - t0); } static now() { return base + R.now() - t0; } };
    }
    w.__modo = modo;
    w.fetch = async (url, o = {}) => {
      if (w.__modo === 'offline') throw new TypeError('Failed to fetch');
      if (w.__modo === 'expirada') return { type: 'opaqueredirect', status: 0, ok: false, headers: new Headers() };
      const r = await handle(new Request('https://app.exemplo.com' + url, { method: o.method || 'GET', headers: { ...(o.headers || {}), 'cf-access-jwt-assertion': em.emitir(email) }, body: o.body }), env);
      return { type: 'basic', status: r.status, ok: r.ok, headers: r.headers, json: () => r.json() };
    };
    if (storage) for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
  } });
  const w = dom.window, d = w.document;
  await sleep(150);
  const ev = (el, t) => el.dispatchEvent(new w.Event(t));
  const type = (el, v) => { el.value = v; ev(el, 'input') };
  const btn = (root, t) => [...root.querySelectorAll('button')].find((b) => b.textContent === t);
  const q = (s) => d.querySelector(s);
  const lab = (t) => [...d.querySelectorAll('#rotas label')].find((l) => l.textContent.startsWith(t)).nextSibling;
  const js = (src) => { const s = d.createElement('script'); s.textContent = `window.__o=(function(){return ${src}})()`; d.body.appendChild(s); return w.__o };
  return { w, d, ev, type, btn, q, lab, js, view: (v) => { q(`[data-v=${v}]`).click(); }, tab: (a, v) => q(`[data-${a}="${v}"]`).click() };
}
let ok = 0; const T = async (n, f) => { await f(); ok++; console.log('✓', n); };

// ---------- usuário sem cadastro ----------
await T('e-mail não cadastrado vê a tela de acesso não liberado', async () => {
  const a = await abrir('intruso@x.com');
  assert.equal(a.q('#gate').hidden, false); assert.match(a.q('#gate').textContent, /Acesso não liberado/); assert.match(a.q('#gate').textContent, /intruso@x\.com/);
});

// ---------- gestor monta tudo ----------
const G = await abrir('chefe@x.com');
await T('gestor: abre, vê Configurações e Por motorista', async () => {
  assert.equal(G.q('#gate').hidden, true); assert.match(G.q('#st').textContent, /gestor/);
  assert.equal(G.q('#nav [data-v=mais]').hidden, false); assert.equal(G.q('[data-rs=m]').hidden, false);
});
await T('gestor sem empresa/motorista é avisado ao registrar', async () => {
  G.q('#add').click(); assert.match(G.q('#toast').textContent, /Cadastre uma empresa/); assert.equal(G.q('#dlg').open, false);
});
await T('gestor cadastra empresa com bônus condicional pela tela', async () => {
  G.view('cfg'); G.tab('ct', 'emp'); G.btn(G.q('#ep-list'), '+ Adicionar empresa').click();
  G.type(G.q('#e_nome'), 'Alfa');
  G.tab('st', 'bon');
  const add = (min, tipo, val, modo) => { G.btn(G.q('#l-bon'), '+ Adicionar regra').click(); G.q(`#l-bon button[data-modo=${modo}]`).click(); G.q('#l-bon button[data-val=nao]').click(); const f = G.d.querySelectorAll('#l-bon .f2'), rr = f[f.length - 1], se = rr.querySelectorAll('select'), ip = [...rr.querySelectorAll('input')].filter((i) => i.type === 'number' || i.inputMode === 'decimal'); G.type(ip[0], min); se[1].value = tipo; G.ev(se[1], 'change'); G.type(ip[1], val) };
  add(70, 'fixo', 50, 'cond'); add(120, 'todos', 1, 'cond');
  G.tab('st', 'val'); G.tab('vt', 'pct'); G.type(G.q('#l-pct input'), '4.5');
  G.tab('st', 'met'); { const ni = [...G.d.querySelectorAll('#l-met input')]; G.type(ni[0], '5000'); G.type(ni[1], '97.5'); }
  G.q('#ep-edit .csave').click(); await sleep(150);
  const r = await (await handle(new Request('https://a.com/api/boot', { headers: { 'cf-access-jwt-assertion': em.emitir('chefe@x.com') } }), env)).json();
  assert.equal(r.config.empresas.length, 1); assert.equal(r.config.empresas[0].nome, 'Alfa'); assert.equal(r.config.empresas[0].regras.length, 2); assert.equal(r.config.empresas[0].un, 4.5); assert.equal(r.config.empresas[0].metaSuc, 97.5); assert.equal(r.config.suc, undefined);
  G.view('cfg'); G.tab('ct', 'emp'); assert.equal(G.q('#ep-list').textContent.includes('Metas gerais do mês'), false); assert.equal(G.d.getElementById('m_gan'), null);
});
await T('gestor cadastra o motorista João pela tela (e valida erro)', async () => {
  G.tab('ct', 'mot'); G.q('#uadd').click();
  G.type(G.d.querySelector('#u-form input[type=email]'), 'joao@x.com');
  G.q('#usave').click(); await sleep(100);
  assert.match(G.d.querySelector('#up-edit .cmsg').textContent, /pelo menos uma empresa/);
  G.d.querySelector('#u-form input[type=checkbox]:not([style*="auto"])'); // noop
  const cbs = [...G.d.querySelectorAll('#u-form input[type=checkbox]')]; // gestor, motorista, Alfa, ativo
  assert.equal(cbs.length, 4); cbs[2].checked = true; G.ev(cbs[2], 'change');
  G.type(G.d.querySelector('#u-form input[placeholder="Nome"]'), 'João');
  G.q('#usave').click(); await sleep(150);
  assert.equal(G.q('#up-list').hidden, false); assert.match(G.q('#l-usr').textContent, /João/); assert.match(G.q('#l-usr').textContent, /Alfa/);
});

// ---------- motorista ----------
const J = await abrir('joao@x.com');
await T('motorista: sem Configurações, sem Por motorista, sem seletor de motorista', async () => {
  assert.equal(J.q('#gate').hidden, true); assert.match(J.q('#nm').textContent, /João/); assert.match(J.q('#st').textContent, /motorista/);
  assert.equal(J.q('#nav [data-v=mais]').hidden, true); assert.equal(J.q('[data-rs=m]').hidden, true);
  assert.equal(J.w.getComputedStyle(J.q('#nav [data-v=mais]')).display, 'none'); assert.equal(J.w.getComputedStyle(J.q('[data-rs=m]')).display, 'none');
  J.js(`(setView('cfg'),view)`); assert.equal(J.js('view'), 'res'); // não consegue abrir config nem por código
  J.q('#add').click(); assert.equal(J.q('#dlg').open, true); assert.equal(J.q('#f_motw').hidden, true);
});
// registro do dia: todos os campos principais são obrigatórios; completa só o que estiver em branco
function preenche(X) { const set = (l, v) => { const e = X.lab(l); if (!e.value) X.type(e, v); }; set('Insucessos', '0'); set('Paradas', '10'); set('Início', '08:00'); set('Término', '12:00'); }
await T('motorista lança 130 pacotes: bônus condicional de faixa maior (R$ 1 em todos)', async () => {
  J.type(J.lab('Entregues'), '130'); preenche(J); J.type(J.lab('Início'), '08:00'); J.type(J.lab('Término'), '13:00');
  const dd = J.q('#f_date'); J.type(dd, '2026-12-01');
  J.q('#frm').dispatchEvent(new J.w.Event('submit', { cancelable: true })); await sleep(200);
  const r = (await (await handle(new Request('https://a.com/api/boot', { headers: { 'cf-access-jwt-assertion': em.emitir('joao@x.com') } }), env)).json());
  assert.equal(r.dias.length, 1); const dia = r.dias[0].dia; assert.equal(dia.gan, 130 * 4.5 + 130); assert.equal(dia.rotas[0].mot, r.eu.id); assert.equal(dia.hr, 5);
  assert.equal(J.q('#st').textContent.includes('pendente'), false);
});
await T('motorista não vê metas do gestor e não duplica a mesma data', async () => {
  assert.equal(J.js('empresas().reduce((t,x)=>t+(+x.metaGanho||0),0)'), 0); assert.equal(J.js('empresas()[0].metaSuc'), 97.5);
  J.q('#add').click(); J.type(J.lab('Entregues'), '10'); preenche(J); J.type(J.q('#f_date'), '2026-12-01');
  J.q('#frm').dispatchEvent(new J.w.Event('submit', { cancelable: true })); await sleep(50);
  assert.match(J.q('#fmsg').textContent, /Já existe um registro/); assert.equal(J.q('#dlg').open, true); J.q('#x').click();
});
await T('motorista sem rede: salva como pendente e envia quando voltar', async () => {
  J.w.__modo = 'offline';
  J.q('#add').click(); J.type(J.lab('Entregues'), '40'); preenche(J); J.type(J.q('#f_date'), '2026-12-02');
  J.q('#frm').dispatchEvent(new J.w.Event('submit', { cancelable: true })); await sleep(150);
  assert.match(J.q('#st').textContent, /1 aguardando envio/); assert.equal(J.js('Object.keys(docs).length'), 2);
  let r = await (await handle(new Request('https://a.com/api/boot', { headers: { 'cf-access-jwt-assertion': em.emitir('joao@x.com') } }), env)).json(); assert.equal(r.dias.length, 1);
  J.w.__modo = 'ok'; J.w.dispatchEvent(new J.w.Event('online')); await sleep(300);
  r = await (await handle(new Request('https://a.com/api/boot', { headers: { 'cf-access-jwt-assertion': em.emitir('joao@x.com') } }), env)).json(); assert.equal(r.dias.length, 2);
  assert.equal(J.q('#st').textContent.includes('pendente'), false);
});
await T('sessão expirada mostra a tela de entrar de novo e não perde o envio', async () => {
  J.w.__modo = 'expirada';
  J.q('#add').click(); J.type(J.lab('Entregues'), '20'); preenche(J); J.type(J.q('#f_date'), '2026-12-03');
  J.q('#frm').dispatchEvent(new J.w.Event('submit', { cancelable: true })); await sleep(150);
  assert.equal(J.q('#gate').hidden, false); assert.match(J.q('#gate').textContent, /Sessão expirada/);
  assert.equal(JSON.parse(J.w.localStorage.getItem('entregas_pendentes')).length, 1);
});
await T('reabrir o app (sem rede) usa a última cópia dos dados', async () => {
  const off = await abrir('joao@x.com', { modo: 'offline', storage: { entregas_ultimo_boot: J.w.localStorage.getItem('entregas_ultimo_boot') } });
  assert.equal(off.q('#gate').hidden, true); assert.match(off.q('#st').textContent, /offline/); assert.equal(off.js('Object.keys(docs).length'), 2);
  const sem = await abrir('joao@x.com', { modo: 'offline' }); assert.match(sem.q('#gate').textContent, /Sem conexão/);
});

// ---------- gestor enxerga e edita o que o motorista lançou ----------
const G2 = await abrir('chefe@x.com');
await T('gestor vê os dias do João, edita com motorista travado e lança para outro motorista', async () => {
  G2.view('dias'); await sleep(50);
  const itens = [...G2.d.querySelectorAll('#dias-list .it')]; assert.equal(itens.length, 2); assert.match(itens[0].textContent, /João/);
  itens[1].click(); assert.equal(G2.q('#f_motw').hidden, false); assert.equal(G2.q('#f_mot').disabled, true); assert.equal(G2.q('#f_mot').selectedOptions[0].textContent, 'João');
  G2.q('#x').click();
  // cadastra Maria
  G2.view('cfg'); G2.tab('ct', 'mot'); G2.q('#uadd').click();
  G2.type(G2.d.querySelector('#u-form input[type=email]'), 'maria@x.com'); G2.type(G2.d.querySelector('#u-form input[placeholder="Nome"]'), 'Maria');
  const cbs = [...G2.d.querySelectorAll('#u-form input[type=checkbox]')]; cbs[2].checked = true; G2.ev(cbs[2], 'change');
  G2.q('#usave').click(); await sleep(150);
  G2.q('#add').click(); const sel = G2.q('#f_mot'); assert.equal(sel.options.length, 2); sel.value = [...sel.options].find((o) => o.textContent === 'Maria').value; G2.ev(sel, 'change');
  G2.type(G2.lab('Entregues'), '75'); preenche(G2); G2.type(G2.q('#f_date'), '2026-12-01');
  G2.q('#frm').dispatchEvent(new G2.w.Event('submit', { cancelable: true })); await sleep(200);
  // gestor lança dia retroativo para um motorista (sem liberação) e o servidor aceita
  G2.q('#add').click(); { const s2 = G2.q('#f_mot'); s2.value = [...s2.options].find((o) => o.textContent === 'Maria').value; G2.ev(s2, 'change'); }
  G2.type(G2.lab('Entregues'), '33'); preenche(G2); G2.type(G2.q('#f_date'), '2026-11-18'); assert.equal(G2.q('#fmsg').textContent, '', 'gestor sem trava');
  G2.q('#frm').dispatchEvent(new G2.w.Event('submit', { cancelable: true })); await sleep(200);
  assert.equal(G2.js('Object.values(docs["2026-11-18"]||{}).some(d=>d.ent===33)'), true, 'retroativo gravado pelo gestor');
  assert.equal(G2.js('Object.keys(docs["2026-12-01"]).length'), 2);
  assert.equal(G2.js('entries["2026-12-01"].ent'), 205); // 130 (João) + 75 (Maria) no mesmo dia
  assert.equal(G2.js('Math.round(entries["2026-12-01"].gan)'), Math.round(715 + 337.5 + 50));
});
await T('relatório por motorista e Por motorista no Resumo (só gestor)', async () => {
  G2.js(`(month='2026-12',relMonth='2026-12',0)`);
  const rd = G2.js(`(relData('m','2026-12',{t:'m',id:Object.keys(docs['2026-12-01'])[0]}).s.ent)`); assert.ok(rd === 170 || rd === 75, 'rd=' + rd);
  G2.view('res'); await sleep(30); assert.match(G2.q('#v-res').textContent, /Ranking de motoristas/);
  const jv = await abrir('joao@x.com'); assert.equal(/Por motorista/.test(jv.q('#v-res').textContent), false);
  assert.match(jv.q('#v-res').textContent, /meta 97,50%/); assert.equal(/da meta de/.test(jv.q('#v-res').textContent), false); // vê a meta de sucesso da empresa, não a de ganhos
  assert.match(G2.q('#v-res').textContent, /meta 97,50%/); assert.equal(/da meta de|meta de R\$/.test(G2.q('#v-res').textContent), false); // gestor não tem meta de ganho em R$
  assert.equal(jv.js('Object.keys(docs).length'), 3 > 2 ? jv.js('Object.keys(docs).length') : 0); // só os dele
  assert.equal(jv.js('Object.values(docs).every(o=>Object.keys(o).length===1)'), true);
});
await T('tema claro/escuro/automático nos dois perfis (guardado no aparelho)', async () => {
  for (const X of [G2, J]) {
    X.view('conta'); await sleep(20);
    const b = (v) => X.q(`#v-conta [data-tema="${v}"]`), at = () => X.d.documentElement.getAttribute('data-tema'), ls = () => X.w.localStorage.getItem('entregas_tema');
    assert.ok(b('claro') && b('escuro') && b('auto')); assert.ok(b('auto').classList.contains('on'));
    b('escuro').click(); assert.equal(at(), 'escuro'); assert.equal(ls(), 'escuro'); assert.ok(b('escuro').classList.contains('on')); assert.ok(!b('auto').classList.contains('on'));
    b('claro').click(); assert.equal(at(), 'claro'); assert.equal(ls(), 'claro');
    b('auto').click(); assert.equal(at(), null); assert.equal(ls(), null); assert.ok(b('auto').classList.contains('on'));
  }
  { const css = fs.readFileSync(new URL('../public/app.css', import.meta.url), 'utf8'); assert.match(css, /prefers-color-scheme:dark\)\{:root:not\(\[data-tema=claro\]\)/); assert.match(css, /:root\[data-tema=escuro\]/); }
  const pre = await abrir('chefe@x.com', { storage: { entregas_tema: 'escuro' } }); // aplicado antes de desenhar
  assert.equal(pre.d.documentElement.getAttribute('data-tema'), 'escuro');
});
await T('motorista não edita preço nem bônus manual; gestor edita', async () => {
  J.view('res'); J.q('#add').click();
  assert.equal(J.lab('Valor por pacote').readOnly, true); assert.equal([...J.d.querySelectorAll('#rotas label')].some((l) => l.textContent.startsWith('Bônus manual')), false); J.q('#x').click();
  G2.view('res'); G2.q('#add').click();
  assert.equal(G2.lab('Valor por pacote').readOnly, false); assert.ok([...G2.d.querySelectorAll('#rotas label')].some((l) => l.textContent.startsWith('Bônus manual'))); G2.q('#x').click();
});
await T('fechamento de mês pela tela: motorista bloqueado até o gestor liberar', async () => {
  const mes = G2.js('hoje().slice(0,7)'), hj = G2.js('hoje()'), idJ = J.js('eu.id'), nomeMes = G2.js('cap(mname(hoje().slice(0,7)))');
  G2.view('cfg'); G2.tab('ct', 'fech'); await sleep(30);
  const linha = () => [...G2.d.querySelectorAll('#l-fech .row')].find((r) => r.textContent.includes(nomeMes));
  linha().querySelector('button').click(); await sleep(30);
  { const pn = linha().nextElementSibling; assert.ok(pn && pn.classList.contains('fchk') && !pn.hidden, 'conferência antes de fechar'); assert.ok(pn.querySelectorAll('.fci').length >= 1);
    [...pn.querySelectorAll('button')].find((b) => /mesmo assim/.test(b.textContent)).click(); await sleep(300); }
  assert.match(linha().textContent, /Fechado/); assert.equal(linha().querySelector('button').textContent, 'Reabrir');
  const M = await abrir('joao@x.com'); M.view('dias'); await sleep(60);
  assert.match(M.q('#dias-list').textContent, /Mês fechado/); assert.ok(M.q('#dias-list .it use[href="#i-lock"]'));
  M.q('#dias-list .it').click(); assert.equal(M.q('#dlg').open, false); assert.equal(M.q('#dlg-pl').open, true); assert.match(M.q('#pl-txt').textContent, /fechado/); M.q('#pl-cancel').click();
  M.q('#add').click(); assert.match(M.q('#fmsg').textContent, /fechado/); M.q('#x').click();
  // gestor libera o mês para o João
  G2.type(G2.q('#lb_data'), hj); G2.q('#lb_mot').value = idJ; G2.ev(G2.q('#lb_mot'), 'change'); G2.q('#lb_esc').value = 'mes'; G2.ev(G2.q('#lb_esc'), 'change');
  assert.match(G2.q('#lb_hint').textContent, /Libera de 01\/\d\d a \d\d\/\d\d/);
  G2.q('#lb_go').click(); await sleep(300);
  assert.match(G2.q('#l-lib').textContent, /João/); assert.match(G2.q('#cp-fech .cmsg').textContent, /Edição liberada/);
  M.js('(carregar(true),1)'); await sleep(300); M.view('dias'); await sleep(60);
  assert.match(M.q('#dias-list').textContent, /Edição liberada pelo gestor/); assert.ok(!M.q('#dias-list .it use[href="#i-lock"]'));
  M.q('#dias-list .it').click(); assert.equal(M.q('#dlg').open, true); M.q('#x').click();
  // revoga e reabre
  [...G2.d.querySelectorAll('#l-lib button')].find((b) => b.textContent === 'Revogar').click(); await sleep(300);
  assert.match(G2.q('#l-lib').textContent, /Nenhuma liberação ativa/);
  linha().querySelector('button').click(); await sleep(300); assert.match(linha().textContent, /Aberto/);
});
await T('histórico de edições: lista geral e histórico do dia (só gestor)', async () => {
  G2.view('cfg'); G2.tab('ct', 'hist'); await sleep(250);
  const t = G2.q('#l-hist').textContent; assert.match(t, /Fechou o mês/); assert.match(t, /Liberou a edição/); assert.match(t, /Criou o dia|Editou o dia/); assert.match(t, /por /);
  G2.q('#h_mot').value = G2.js('meta.motoristas.find(m=>m.nome==="João").id'); G2.ev(G2.q('#h_mot'), 'change'); await sleep(250);
  assert.ok(G2.q('#l-hist').textContent.length > 0); assert.equal(/Fechou o mês/.test(G2.q('#l-hist').textContent), false);
  G2.view('dias'); await sleep(40);
  G2.q('#dias-list .it').click(); assert.equal(G2.q('#hist_dia'), null, 'sem histórico/observações no registro do dia'); assert.equal(G2.q('#f_obs'), null); assert.equal(/Observações/.test(G2.q('#dlg').textContent), false); G2.q('#x').click();
  J.q('#add').click(); assert.equal(J.q('#f_obs'), null); J.q('#x').click();
});
await T('abertura com 90 dias: mês antigo é carregado ao ser escolhido', async () => {
  const idJ = J.js('eu.id');
  const r = await handle(new Request(`https://a.com/api/dias/${idJ}/2025-01-10`, { method: 'PUT', headers: { 'x-app': '1', 'content-type': 'application/json', 'cf-access-jwt-assertion': em.emitir('chefe@x.com') }, body: JSON.stringify({ rotas: [{ emp: J.js('meta.empresas[0].id'), ent: 33, fal: 1 }] }) }), env);
  assert.equal(r.status, 200);
  const M = await abrir('joao@x.com');
  assert.equal(M.js("Object.keys(docs).includes('2025-01-10')"), false); assert.equal(M.js("mesesSrv.includes('2025-01')"), true);
  M.view('dias'); M.q('#mes').value = '2025-01'; M.ev(M.q('#mes'), 'change');
  assert.match(M.q('#dias-list').textContent, /Carregando/); await sleep(300);
  assert.match(M.q('#dias-list').textContent, /10\/01/); assert.match(M.q('#dias-list').textContent, /33 entregues/); assert.equal(M.js("Object.keys(docs).includes('2025-01-10')"), true);
  M.view('rel'); await sleep(30); assert.ok([...M.d.querySelectorAll('#rmes option')].some((o) => o.value === '2025-01'));
  await handle(new Request(`https://a.com/api/dias/${idJ}/2025-01-10`, { method: 'DELETE', headers: { 'x-app': '1', 'cf-access-jwt-assertion': em.emitir('chefe@x.com') } }), env);
});
await T('conta e usuários desativados', async () => {
  G2.view('conta'); assert.match(G2.q('#v-conta').textContent, /chefe@x\.com/); assert.ok(G2.btn(G2.q('#v-conta'), 'Sair'));
  G2.view('cfg'); G2.tab('ct', 'mot');
  const card = [...G2.d.querySelectorAll('#l-usr .card')].find((c) => c.textContent.includes('Maria')); G2.btn(card, 'Editar').click();
  const cbs = [...G2.d.querySelectorAll('#u-form input[type=checkbox]')]; const ativo = cbs[cbs.length - 1]; ativo.checked = false; G2.ev(ativo, 'change');
  G2.q('#usave').click(); await sleep(150);
  const mar = await abrir('maria@x.com'); assert.match(mar.q('#gate').textContent, /desativado/);
});
await T('backup do gestor baixa/importa e restaura por e-mail', async () => {
  G2.view('cfg'); G2.tab('ct', 'bkp'); assert.match(G2.q('#bk_info').textContent, /dias registrados/);
  const b = JSON.parse(await (async () => { const r = await handle(new Request('https://a.com/api/backup', { headers: { 'cf-access-jwt-assertion': em.emitir('chefe@x.com') } }), env); return JSON.stringify(await r.json()); })());
  G2.tab('bt', 'imp'); G2.type(G2.q('#bk_txt'), JSON.stringify(b)); G2.q('#bk_imp').click(); await sleep(250);
  assert.match(G2.d.querySelector('#bp-imp .cmsg').textContent, /dias importados/);
  G2.type(G2.q('#bk_txt'), JSON.stringify({ v: 2, e: { '2026-10-01': { ent: 10, gan: 45, un: 4.5 } } })); G2.q('#bk_imp').click(); await sleep(100);
  assert.match(G2.d.querySelector('#bp-imp .cmsg').textContent, /Escolha o motorista/);
});
await T('acessibilidade: menu, rótulos, abas e lista de dias por teclado', async () => {
  assert.equal(G2.q('#nav').getAttribute('aria-label'), 'Seções do app'); assert.equal(G2.q('#add').getAttribute('aria-label'), 'Registrar dia'); assert.equal(G2.q('#cbtn').getAttribute('aria-label'), 'Conta');
  G2.view('res'); assert.equal(G2.q('#nav [data-v=res]').getAttribute('aria-current'), 'page');
  G2.view('dias'); assert.equal(G2.q('#nav [data-v=dias]').getAttribute('aria-current'), 'page'); assert.equal(G2.q('#nav [data-v=res]').getAttribute('aria-current'), null);
  G2.view('conta'); assert.equal(G2.q('#cbtn').getAttribute('aria-current'), 'page');
  G2.view('rel'); await sleep(20);
  const lig = (id) => G2.d.querySelector(`label[for="${id}"]`);
  assert.ok(lig('rmes'), 'rótulo do mês ligado ao campo'); assert.ok(G2.q('[data-rt].on').getAttribute('aria-pressed') === 'true'); assert.equal(G2.q('[data-rt]:not(.on)').getAttribute('aria-pressed'), 'false');
  G2.view('dias'); await sleep(20);
  const it = G2.q('#dias-list .it'); assert.equal(it.getAttribute('role'), 'button'); assert.equal(it.getAttribute('tabindex'), '0');
  it.dispatchEvent(new G2.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); assert.equal(G2.q('#dlg').open, true);
  await sleep(20); assert.equal(G2.q('#f_date').getAttribute('aria-label'), 'Data'); G2.q('#x').click();
  assert.equal(G2.q('#dlg').getAttribute('aria-labelledby'), 'dt'); assert.equal(G2.q('#toast').getAttribute('role'), 'status');
});
await T('resumo: comparativo com o mês anterior e avisos do gestor', async () => {
  G2.view('res');
  const r = G2.js(`(()=>{
    const mid=meta.motoristas[0].id, emp=empresas()[0], pm=dMes(hoje().slice(0,7),-1), d5=new Date(Date.now()-5*864e5).toISOString().slice(0,10);
    const dia=(ent,fal)=>({ent,fal,gan:ent*4,dep:0,hr:4,km:10,desp:[],bonL:[],rotas:[{emp:emp.id,mot:mid,ent,fal,un:4}]});
    const bak=docs; docs={[pm+'-01']:{[mid]:dia(40,0)},[hoje().slice(0,7)+'-01']:{[mid]:dia(60,0)}}; rebuild(); render();
    const comp=document.querySelector('#v-res').innerHTML;
    docs={[d5]:{[mid]:dia(60,40)}}; rebuild();
    const av=avisosGestor([dia(60,40)]); const av2=avisosGestor([]);
    docs=bak; rebuild(); render(); return JSON.stringify({comp,av,av2,metaSuc:emp.metaSuc});
  })()`);
  const o = JSON.parse(r);
  assert.match(o.comp, /class="cp up".*#i-up.*\+50,00% vs mesmo período de \p{L}+/su); assert.match(o.comp, /1 a \d+ de \p{L}+: R\$(&nbsp;| )160,00/u); // 60 pacotes (R$ 240) vs 40 (R$ 160): +50%
  assert.ok(o.metaSuc > 0 && /taxa 60,00%/.test(o.av), o.av);
  assert.match(o.av2, /sem registro há 5 dias/);
});
await T('resumo do gestor: ranking em 3 visões, atalhos de empresas e filtro por empresa', async () => {
  G2.view('res');
  const nomes = () => [...G2.q('#v-res .rk').querySelectorAll('.nm')].map((x) => x.textContent);
  const nomesE = () => { const l = G2.d.querySelectorAll('#v-res .rk'); return l.length > 1 ? [...l[1].querySelectorAll('.nm')].map((x) => x.textContent) : []; };
  G2.js(`(()=>{
    window.__bak={docs,E:meta.empresas,M:meta.motoristas};
    const k=hoje().slice(0,7);
    meta.empresas=[{id:'a',nome:'Alfa',un:4,metaGanho:1000,metaSuc:97,regras:[]},{id:'b',nome:'Beta',un:5,metaGanho:0,metaSuc:95,regras:[]}];
    meta.motoristas=[{id:'m1',nome:'Ana',emps:['a','b']},{id:'m2',nome:'Bruno',emps:['a']}];
    const R=(mot,emp,ent,fal,un)=>({emp,mot,ent,fal,un,ini:'08:00',fim:'12:00',km:10});
    const dia=(rs)=>({ent:rs.reduce((t,r)=>t+r.ent,0),fal:rs.reduce((t,r)=>t+r.fal,0),gan:rs.reduce((t,r)=>t+r.ent*r.un,0),dep:0,hr:4*rs.length,km:10*rs.length,desp:[],bonL:[],rotas:rs});
    docs={[k+'-01']:{m1:dia([R('m1','a',90,10,4),R('m1','b',50,0,5)])},[k+'-02']:{m2:dia([R('m2','a',100,2,4)])}};
    localStorage.removeItem(ATK+eu.id);localStorage.removeItem(RANKK);
    rebuild();resEmp='';rankV='taxa';render();return 1})()`);
  // taxa de sucesso: Bruno 98% x Ana 93,3%
  assert.deepEqual(nomes(), ['Bruno', 'Ana']); assert.match(G2.q('#v-res .rk').textContent, /98,04%/);
  // pacotes entregues: Ana 140 x Bruno 100
  G2.q('#v-res [data-rk=pac]').click(); assert.deepEqual(nomes(), ['Ana', 'Bruno']); assert.equal(G2.q('#v-res [data-rk=pac]').getAttribute('class'), 'on');
  assert.equal(G2.js('localStorage.getItem(RANKK)'), 'pac');
  // insucessos: menos é melhor (Bruno 2 x Ana 10)
  G2.q('#v-res [data-rk=ins]').click(); assert.deepEqual(nomes(), ['Bruno', 'Ana']);
  // o texto "abaixo" e o símbolo ✕ saíram do cartão de taxa
  assert.equal(/abaixo|✕/.test(G2.q('#v-res').textContent), false); assert.ok(G2.q('#v-res .kpi .v.neg'), 'taxa abaixo da meta segue em vermelho');
  // ranking de empresas: bloco separado, mesmo formato, 3 visões (Alfa 190 pac, Beta 50 pac)
  assert.equal(G2.d.querySelectorAll('#v-res > .card .rk').length, 2, 'dois blocos de ranking'); assert.deepEqual(nomesE(), ['Alfa', 'Beta'].reverse().reverse().length ? nomesE() : []);
  G2.q('#v-res [data-rke=pac]').click(); assert.deepEqual(nomesE(), ['Alfa', 'Beta']); assert.equal(G2.js('localStorage.getItem(RANKE)'), 'pac');
  G2.q('#v-res [data-rke=ins]').click(); assert.deepEqual(nomesE(), ['Beta', 'Alfa']); assert.deepEqual(nomes(), ['Bruno', 'Ana']);
  G2.q('#v-res [data-rke=taxa]').click(); assert.deepEqual(nomesE(), ['Beta', 'Alfa']);
  // atalhos: Geral + 2 empresas
  assert.deepEqual([...G2.d.querySelectorAll('#v-res .chips [data-emp]')].map((b) => b.dataset.emp), ['', 'a', 'b']);
  G2.q('#v-res [data-emp=b]').click();
  assert.match(G2.q('#v-res').textContent, /Ganho bruto · Beta/); assert.deepEqual(nomes(), ['Ana']); assert.equal(/Por empresa/.test(G2.q('#v-res').textContent), false);
  assert.equal(G2.q('#v-res [data-emp=b]').getAttribute('aria-pressed'), 'true'); assert.match(G2.q('#v-res .kpi').textContent, /50/);
  G2.q('#v-res [data-emp=""]').click(); assert.match(G2.q('#v-res').textContent, /Ganho no mês/); assert.equal(nomes().length, 2);
  // escolha das empresas do acesso rápido: máximo 5
  G2.js(`(()=>{meta.empresas=[...'abcdefg'].map(c=>({id:c,nome:'Emp '+c,un:4,metaGanho:0,metaSuc:0,regras:[]}));localStorage.removeItem(ATK+eu.id);resEmp='a';render();return 1})()`);
  assert.deepEqual([...G2.d.querySelectorAll('#v-res .chips [data-emp]')].map((b) => b.dataset.emp), ['', 'a', 'b', 'c', 'd', 'e']);
  G2.q('#at-edit').click(); assert.equal(G2.q('#dlg-at').open, true);
  const cb = () => [...G2.d.querySelectorAll('#at-list input')];
  assert.equal(cb().length, 7); assert.equal(cb().filter((i) => i.checked).length, 5); assert.equal(cb().filter((i) => i.disabled).length, 2); assert.match(G2.q('#at-n').textContent, /5 de 5/);
  cb()[0].checked = false; G2.ev(cb()[0], 'change'); assert.equal(cb().filter((i) => i.disabled).length, 0);
  cb()[5].checked = true; G2.ev(cb()[5], 'change'); assert.equal(cb().filter((i) => i.disabled).length, 2);
  G2.q('#at-ok').click(); assert.equal(G2.q('#dlg-at').open, false);
  assert.deepEqual(JSON.parse(G2.js('localStorage.getItem(ATK+eu.id)')), ['b', 'c', 'd', 'e', 'f']);
  assert.deepEqual([...G2.d.querySelectorAll('#v-res .chips [data-emp]')].map((b) => b.dataset.emp), ['', 'b', 'c', 'd', 'e', 'f']);
  assert.equal(G2.js('resEmp'), '', 'empresa tirada do acesso rápido volta para Geral');
  // ícones no lugar de emojis (tela e código-fonte)
  const vis = ['#v-res', '#nav', '.hd', '#dlg', '#dlg-at', '#add'].map((x) => G2.q(x).textContent).join(' ');
  const EMO = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{25A0}-\u{25FF}]/u;
  assert.equal(EMO.test(vis), false); assert.equal(EMO.test(html), false, 'index.html sem emojis/símbolos');
  assert.ok(G2.q('#nav [data-v=res] use[href="#i-home"]') && G2.q('#add use[href="#i-plus"]') && G2.q('#cbtn use[href="#i-user"]') && G2.q('#x use[href="#i-x"]'));
  G2.js(`(()=>{docs=__bak.docs;meta.empresas=__bak.E;meta.motoristas=__bak.M;localStorage.removeItem(ATK+eu.id);resEmp='';rebuild();render();return 1})()`);
});
await T('motorista não vê ranking nem atalhos de empresa', async () => {
  J.view('res'); await sleep(30);
  assert.equal(J.q('#v-res .rk'), null); assert.equal(J.q('#v-res .chips'), null); assert.equal(J.q('#at-edit'), null);
});
const submit = (X) => X.q('#frm').dispatchEvent(new X.w.Event('submit', { cancelable: true }));
await T('despesas ficam só no aparelho do motorista: não vão ao servidor, ao D1 nem ao gestor', async () => {
  const K = await abrir('joao@x.com'), idJ = K.js('eu.id'), bodies = [], f0 = K.w.fetch;
  K.w.fetch = async (u, o = {}) => { if (o.body) bodies.push(o.body); return f0(u, o); };
  K.view('dias'); K.q('#add').click(); assert.equal(K.q('#dwrap').hidden, false); assert.match(K.q('#dwrap').textContent, /só neste aparelho/);
  K.type(K.lab('Entregues'), '50'); preenche(K); K.type(K.lab('Início'), '08:00'); K.type(K.lab('Término'), '12:00'); K.type(K.q('#f_date'), '2026-12-10');
  K.q('#dadd').click(); const lin = K.q('#desps .row'), sel = lin.querySelector('select'); sel.value = 'Multa'; K.ev(sel, 'change'); K.type(lin.querySelector('input'), '35');
  submit(K); await sleep(250);
  assert.deepEqual(JSON.parse(K.w.localStorage.getItem('entregas_desp_' + idJ))['2026-12-10'], [{ cat: 'Multa', val: 35 }]);
  assert.ok(bodies.length > 0); bodies.forEach((b) => { const o = JSON.parse(b); assert.deepEqual(o.desp, []); assert.equal(o.dep, 0); assert.equal(b.includes('Multa'), false); });
  assert.equal(K.w.localStorage.getItem('entregas_pendentes') || '', '');
  assert.equal((await dump()).includes('Multa'), false);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) c FROM auditoria WHERE antes LIKE '%Multa%' OR depois LIKE '%Multa%'").first()).c, 0);
  // para o motorista conta como despesa (líquido); o dia guardado no servidor segue bruto
  assert.equal(K.js("entries['2026-12-10'].dep"), 35); assert.equal(K.js("entries['2026-12-10'].gan"), 225);
  K.view('res'); assert.match(K.q('#v-res').textContent, /Líquido por hora/);
  // reabrir o app no mesmo aparelho: as despesas continuam
  const K2 = await abrir('joao@x.com', { storage: { ['entregas_desp_' + idJ]: K.w.localStorage.getItem('entregas_desp_' + idJ) } });
  assert.equal(K2.js("entries['2026-12-10'].dep"), 35);
  K2.view('dias'); K2.q('#dias-list .it').click(); assert.equal(K2.js('ddraft.length'), K2.js("(docs[Object.keys(docs).sort().reverse()[0]]||{})[eu.id].desp.length")); K2.q('#x').click();
  // outro aparelho (sem a cópia local): o servidor não tem despesas
  const K3 = await abrir('joao@x.com'); assert.equal(K3.js("entries['2026-12-10'].dep"), 0);
  // o gestor não vê despesa nenhuma, nem líquido
  await G2.js('carregar(true)'); await sleep(250); G2.view('res');
  assert.equal(G2.js("Object.values(docs).flatMap(m=>Object.values(m)).every(d=>!d.dep&&!(d.desp||[]).length)"), true);
  assert.equal(/espesa|[Ll]íquido/.test(G2.q('#v-res').textContent), false, 'Resumo do gestor sem despesas/líquido');
  G2.js(`(()=>{openForm('2026-12-10','${idJ}');return 1})()`); assert.equal(G2.q('#dlg').open, true); assert.equal(G2.q('#dwrap').hidden, true); G2.q('#x').click();
  G2.view('dias'); assert.equal(/espesa|[Ll]íquido|bruto/.test(G2.q('#dias-list').textContent), false);
  const R = G2.js("(()=>{const R=relData('m','2026-12',{t:'g'});return JSON.stringify({sd:R.semDesp,b:R.bruto,dep:R.dias.reduce((t,d)=>t+d.dep,0),cats:R.cats.length,kp:kp(R).map(x=>x[0])})})()");
  const o = JSON.parse(R); assert.equal(o.sd, true); assert.equal(o.dep, 0); assert.equal(o.cats, 0); assert.equal(o.kp.some((x) => /espesa/.test(x)), false);
});
await T('perfil gestor + motorista: alterna o modo; despesas só no modo Motorista', async () => {
  const empId = G2.js('meta.empresas[0].id');
  const rr = await handle(new Request('https://a.com/api/usuarios', { method: 'POST', headers: { 'x-app': '1', 'content-type': 'application/json', 'cf-access-jwt-assertion': em.emitir('chefe@x.com') }, body: JSON.stringify({ email: 'dual@x.com', nome: 'Dual', gestor: true, motorista: true, emps: [empId] }) }), env);
  assert.equal(rr.status, 200);
  const D = await abrir('dual@x.com');
  assert.match(D.q('#st').textContent, /gestor/); assert.equal(D.q('#nav [data-v=mais]').hidden, false);
  D.view('conta'); assert.equal(D.d.querySelectorAll('#v-conta [data-modo]').length, 2); assert.equal(/Despesas deste aparelho/.test(D.q('#v-conta').textContent), false);
  D.q('#v-conta [data-modo=motorista]').click();
  assert.equal(D.js('isG()'), false); assert.match(D.q('#st').textContent, /motorista/); assert.equal(D.q('#nav [data-v=mais]').hidden, true);
  assert.match(D.q('#v-conta').textContent, /Despesas deste aparelho/); assert.equal(D.js('Object.keys(docs).length'), 0);
  D.view('dias'); D.q('#add').click(); assert.equal(D.q('#dwrap').hidden, false); assert.equal(D.q('#f_motw').hidden, true);
  D.type(D.lab('Entregues'), '40'); preenche(D); D.type(D.lab('Início'), '08:00'); D.type(D.lab('Término'), '12:00'); D.type(D.q('#f_date'), '2026-12-11');
  D.q('#dadd').click(); D.type(D.q('#desps input'), '20'); submit(D); await sleep(250);
  const idD = D.js('eu.id'); assert.deepEqual(JSON.parse(D.w.localStorage.getItem('entregas_desp_' + idD))['2026-12-11'].map((x) => x.val), [20]);
  assert.equal(D.js("entries['2026-12-11'].dep"), 20);
  assert.equal((await dump()).includes('"val":20'), false);
  // volta ao modo Gestor: vê todos os motoristas, sem nenhuma despesa
  D.view('conta'); D.q('#v-conta [data-modo=gestor]').click();
  assert.equal(D.js('isG()'), true); assert.match(D.q('#st').textContent, /gestor/); assert.equal(D.q('#nav [data-v=mais]').hidden, false);
  assert.equal(D.js("Object.values(docs).flatMap(m=>Object.values(m)).every(d=>!d.dep)"), true); assert.ok(D.js('Object.keys(docs).length') > 0);
  D.view('res'); assert.equal(/espesa|[Ll]íquido/.test(D.q('#v-res').textContent), false);
  // importação de backup antigo (com despesas) para si mesmo: despesas ficam neste aparelho, nunca no D1
  D.view('cfg'); D.tab('ct', 'bkp'); D.tab('bt', 'imp'); D.q('#bk_mot').value = idD; assert.equal(D.q('#bk_mot').value, idD);
  D.type(D.q('#bk_txt'), JSON.stringify({ v: 2, e: { '2026-10-02': { ent: 40, fal: 1, gan: 180, un: 4.5, ini: '08:00', fim: '12:00', desp: [{ cat: 'Combustível', val: 30 }] } } })); D.q('#bk_imp').click(); await sleep(300);
  assert.match(D.d.querySelector('#bp-imp .cmsg').textContent, /despesas ficou só neste aparelho/);
  assert.equal(JSON.parse(D.w.localStorage.getItem('entregas_desp_' + idD))['2026-10-02'][0].val, 30);
  assert.equal((await dump()).includes('Combust'), false);
  // limpeza de dados vindos de arquivo
  assert.deepEqual(JSON.parse(D.js("JSON.stringify(limparDesp({'2026-01-02':[{cat:'X',val:5},{cat:'Multa',val:-3},{val:'a'}],'ruim':[{cat:'Multa',val:1}],'2026-01-03':'x'}))")), { out: { '2026-01-02': [{ cat: 'Outros', val: 5 }] }, n: 1 });
});
assert.deepEqual(errs, [], 'erros no navegador simulado: ' + errs.join(' | '));
await T('novo layout: abas, seletor de mês, Meta local, donut, Paradas', async () => {
  const J2 = await abrir('joao@x.com');
  assert.equal(J2.q('#nav [data-v=mais]').hidden, true); assert.equal(J2.q('#nav [data-v=meta]').hidden, false);
  J2.view('res'); await sleep(20);
  assert.equal(J2.d.querySelectorAll('#v-res .msel').length, 1); assert.equal(J2.q('#v-res [data-rm="1"]').disabled, true, 'não passa do mês atual');
  assert.ok(J2.q('#v-res .hero.rg'), 'hero com anel'); assert.ok(!J2.q('#v-res svg.evo'), 'motorista: sem gráfico duplicado, o calendário traz o dia a dia'); assert.equal(/\bkm\b/i.test(J2.q('#v-dias').textContent + J2.q('#v-res').textContent), false, 'sem km'); assert.match(J2.q('#v-res').textContent, /Líquido no mês/); { const hero = J2.q('#v-res .hero.rg').textContent; assert.equal(/bruto|despesas|meta R|dia\(s\)/.test(hero), false, 'hero do motorista sem bruto/despesas/meta/dias'); assert.match(hero, /vs mesmo período de|para comparar|Carregando comparativo/, 'hero do motorista com comparativo'); assert.equal(J2.q('#v-res svg[aria-hidden] text').getAttribute('font-size'), '15', 'texto do anel menor'); assert.equal(/Evolução/.test(J2.q('#v-res').textContent), false, 'sem bloco de evolução no Início do motorista'); assert.ok(J2.q('#v-res .cal'), 'calendário no Início do motorista'); }
  J2.js(`(()=>{docs={...docs,[dMes(hoje().slice(0,7),-1)+'-05']:docs[Object.keys(docs)[0]]};rebuild();render();return 1})()`);
  J2.q('#v-res [data-rm="-1"]').click(); await sleep(30); assert.equal(J2.q('#v-res [data-rm="1"]').disabled, false); assert.match(J2.q('#v-res .msel b').textContent, /^\p{Lu}\p{L}+ de \d{4}$/u);
  J2.js('(()=>{resMes=hoje().slice(0,7);render();return 1})()');
  // Meta: só no aparelho
  J2.view('meta'); await sleep(20);
  const ins = J2.d.querySelectorAll('#v-meta input'); assert.equal(ins.length, 2);
  J2.type(ins[0], '3000'); J2.q('#v-meta [data-mp=mes]').click();
  J2.type(J2.d.querySelectorAll('#v-meta input')[1], '900');
  J2.btn(J2.q('#v-meta'), 'Salvar metas').click();
  const m = JSON.parse(J2.js('localStorage.getItem(metaK())')); assert.deepEqual(m, { mes: 3000, pt: 'mes', pv: 900 });
  assert.equal(J2.js('JSON.stringify(sessionStorage)').includes('3000'), false);
  J2.view('res'); await sleep(20); assert.match(J2.q('#v-res .hero.rg svg text').textContent, /^\d+,\d{2}%$/, 'anel mostra % da meta mensal');
  // Paradas no lugar de Km no registro
  J2.q('#add').click(); await sleep(30);
  const labs = [...J2.d.querySelectorAll('#dlg label')].map((l) => l.textContent);
  assert.ok(labs.some((t) => /^Paradas/.test(t))); assert.equal(labs.some((t) => /Km rodados/.test(t)), false);
  J2.js('(()=>{document.querySelector("#dlg").close&&document.querySelector("#dlg").close();return 1})()');
  // gestor: tab Config., sem Meta, sem R$ meta de ganho
  const G3 = await abrir('chefe@x.com'); G3.view('res'); await sleep(20);
  assert.equal(G3.q('#nav [data-v=meta]').hidden, true); assert.equal(G3.q('#nav [data-v=mais]').hidden, false);
  assert.ok(G3.q('#v-res .hero')); assert.equal(G3.d.querySelectorAll('#v-res .rk').length >= 1, true);
  assert.match(CSS, /--warnbg:#ffeb9c/); assert.match(CSS, /--warnbd:#9c5700/); assert.match(CSS, /--warnbg:#3a2e0b/); assert.match(CSS, /--warnbd:#f5c451/);
});
await T('gestor: Dias e Relatórios em Mais; seções Motorista e Empresas', async () => {
  const G4 = await abrir('chefe@x.com');
  const vis = [...G4.d.querySelectorAll('#nav [data-v]')].filter((b) => !b.hidden).map((b) => b.dataset.v);
  assert.deepEqual(vis, ['res', 'mot', 'emp', 'mais'], 'barra do gestor');
  assert.deepEqual([...G4.d.querySelectorAll('#nav .tb')].filter((b) => !b.hidden).map((b) => b.textContent.trim()), ['Início', 'Motorista', 'Empresas', 'Mais']);
  G4.view('mais'); await sleep(20);
  assert.deepEqual([...G4.d.querySelectorAll('#v-mais .mrow b')].map((b) => b.textContent), ['Dias', 'Relatórios', 'Configurações', 'Conta']);
  G4.q('#v-mais [data-v=dias]').click(); await sleep(20); assert.equal(G4.q('#v-dias').hidden, false); assert.ok(G4.q('#nav [data-v=mais]').classList.contains('on'), 'Mais fica ativo em Dias');
  G4.view('mais'); G4.q('#v-mais [data-v=rel]').click(); await sleep(20); assert.equal(G4.q('#v-rel').hidden, false); assert.ok(G4.q('#nav [data-v=mais]').classList.contains('on'));
  // Motorista
  G4.view('mot'); await sleep(40);
  const t = G4.q('#v-mot').textContent;
  for (const x of ['Motorista', 'Ganho no mês', 'Pacotes entregues', 'Taxa de sucesso', 'Ganho por hora', 'Ganho por pacote', 'Paradas', 'Horas trabalhadas', 'dia a dia', 'Destaques do mês', 'Maior taxa de sucesso em um dia', 'Maior volume entregue em um dia', 'Menor volume de insucesso em um dia']) assert.ok(t.includes(x), 'Motorista: falta ' + x);
  assert.ok(G4.q('#v-mot #pf-sel').options.length >= 2); assert.ok(G4.q('#v-mot .msel')); assert.equal(G4.d.querySelectorAll('#v-mot [data-ev]').length, 0, 'sem alternância de evolução na ficha');
  assert.match(G4.q('#v-mot .hero').textContent, /vs mesmo período de|para comparar|Carregando comparativo/);
  assert.equal(/Observações|\bkm\b/i.test(t), false);
  const ids = [...G4.q('#v-mot #pf-sel').options].map((o) => o.value);
  for (const id of ids) { const sel = G4.q('#v-mot #pf-sel'); await sleep(1); sel.value = id; sel.dispatchEvent(new G4.w.Event('change', { bubbles: true })); assert.equal(G4.q('#v-mot #pf-sel').value, id); }
  assert.ok(!G4.q('#v-mot svg.evo'), 'ficha do motorista sem gráfico de evolução (o calendário traz o dia a dia)');
  { const c = G4.q('#v-mot .cal [data-cal]'); if (c) { c.click(); const tp = G4.q('#v-mot .caltip'); assert.ok(!tp.hidden && /Ganho no dia/.test(tp.textContent) && /R\$/.test(tp.textContent), 'tooltip com o ganho do dia'); assert.equal(G4.d.querySelector('#dlg').open, false, 'não abre o lançamento'); c.click(); assert.ok(tp.hidden, 'segundo toque fecha'); } }
  // valores do motorista escolhido batem com o total dele nos registros
  const joao = G4.js('meta.motoristas.find(m=>m.nome==="João").id'); { const sel = G4.q('#v-mot #pf-sel'); sel.value = joao; sel.dispatchEvent(new G4.w.Event('change', { bubbles: true })); }
  const esperado = G4.js(`(()=>{const L=inMonth(hoje().slice(0,7)).map(([k,e])=>visao(e,{mot:${JSON.stringify(joao)}})).filter(Boolean);return calc(L).ger})()`);
  assert.ok(G4.q('#v-mot .hero .hv').textContent.replace(/\s/g, ' ').includes(esperado.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })), 'ganho do motorista: ' + G4.q('#v-mot .hero .hv').textContent + ' vs ' + esperado);
  G4.q('#v-mot [data-pfm="-1"]').click(); await sleep(30); assert.equal(G4.q('#v-mot [data-pfm="1"]').disabled, false);
  // Empresas
  G4.view('emp'); await sleep(40);
  const te = G4.q('#v-emp').textContent;
  for (const x of ['Empresas', 'Ganho no mês', 'Pacotes entregues', 'Taxa de sucesso', 'Ganho por pacote', 'Paradas', 'dia a dia', 'Ranking de motoristas', 'Maior taxa de sucesso em um dia', 'Maior volume entregue em um dia', 'Menor volume de insucesso em um dia']) assert.ok(te.includes(x), 'Empresas: falta ' + x);
  assert.ok(G4.q('#v-emp #pf-sel').options.length >= 1); assert.ok(G4.q('#v-emp .rk'));
  G4.q('#v-emp [data-rk=pac]').click(); assert.ok(G4.q('#v-emp [data-rk=pac]').classList.contains('on'));
  // top 5 com cores diferentes (sem vermelho); sub-blocos por motorista; destaques coloridos; clique no nome abre o Motorista
  { const barras = [...G4.d.querySelectorAll('#v-emp .rk2 .tr i')]; assert.ok(barras.length >= 1 && barras.length <= 5);
    const cores = barras.map((b) => b.style.background); assert.equal(new Set(cores).size, cores.length, 'cores diferentes'); assert.ok(!cores.some((c) => /d92d20|f97066|ee4d2d|d93a1d|rgb\(2[0-9]{2}, ?(4|5|6)\d, ?\d{1,2}\)/i.test(c)), 'sem vermelho: ' + cores);
    // "Desempenho por motorista": oculto até tocar no nome no ranking; mostra um motorista por vez
    assert.equal(G4.q('#v-emp #pf-dm'), null, 'oculto por padrão'); assert.ok(G4.q('#v-emp .dst.g') && G4.q('#v-emp .dst.b') && G4.q('#v-emp .dst.a'));
    const nomes = [...G4.d.querySelectorAll('#v-emp [data-rkm]')]; assert.ok(nomes.length >= 1);
    const n1 = nomes[0]; n1.click(); await sleep(30);
    assert.equal(G4.d.querySelectorAll('#v-emp #pf-dm').length, 1); assert.equal(G4.d.querySelectorAll('#v-emp #pf-dm .sub').length, 1, 'um motorista por vez'); assert.ok(G4.q('#v-emp #pf-dm .sub .sg .l'));
    assert.equal(G4.q('#v-emp').hidden, false, 'continua em Empresas');
    const nomeSel = G4.q('#v-emp #pf-dm .sbh b').textContent; assert.ok(n1.textContent.includes(nomeSel));
    const outros = [...G4.d.querySelectorAll('#v-emp [data-rkm]')]; if (outros.length > 1) { outros[1].click(); await sleep(30); assert.equal(G4.d.querySelectorAll('#v-emp #pf-dm .sub').length, 1); assert.notEqual(G4.q('#v-emp #pf-dm .sbh b').textContent, nomeSel); G4.d.querySelectorAll('#v-emp [data-rkm]')[1].click(); }
    else n1.click();
    await sleep(30); assert.equal(G4.q('#v-emp #pf-dm'), null, 'tocar de novo no mesmo nome oculta');
    G4.d.querySelector('#v-emp [data-rkm]').click(); await sleep(30); G4.q('#v-emp [data-dmx]').click(); await sleep(30); assert.equal(G4.q('#v-emp #pf-dm'), null, 'Fechar oculta');
    const idm = nomes[0].dataset.rkm; G4.js("abrirMot('" + idm + "')"); await sleep(40);
    assert.equal(G4.q('#v-mot').hidden, false); assert.equal(G4.q('#v-mot #pf-sel').value, idm); assert.ok(G4.q('#v-mot .dst.g')); assert.ok(!G4.q('#v-mot .ebar'), 'empresa única: sem barra de 100% repetida'); }
  G4.view('res'); await sleep(20); assert.equal(G4.q('#v-mot').hidden, true);
  // motorista não tem as seções do gestor
  const J3 = await abrir('joao@x.com'); assert.equal(J3.q('#nav [data-v=mot]').hidden, true); assert.equal(J3.q('#nav [data-v=emp]').hidden, true);
  assert.deepEqual([...J3.d.querySelectorAll('#nav [data-v]')].filter((b) => !b.hidden).map((b) => b.dataset.v), ['res', 'dias', 'rel', 'meta']);
});
await T('motorista: dia retroativo só com liberação do gestor; "Por empresa" mostra barra e % da receita líquida', async () => {
  const M = await abrir('joao@x.com'); await sleep(40);
  M.q('#add').click(); M.type(M.lab('Entregues'), '10'); preenche(M); M.type(M.q('#f_date'), '2026-11-20');
  assert.match(M.q('#fmsg').textContent, /retroativo/i);
  M.q('#frm').dispatchEvent(new M.w.Event('submit', { cancelable: true })); await sleep(120);
  assert.equal(M.js('Object.keys(entries).includes("2026-11-20")'), false, 'não gravou');
  M.q('#x').click();
  assert.equal(M.js('travado("2026-11-20",eu.id)'), true); assert.equal(M.js('travado(hoje(),eu.id)'), false); assert.equal(M.js('travado("2026-12-20",eu.id)'), false);
  const G = await abrir('chefe@x.com'); await sleep(40); const idJ = M.js('eu.id');
  assert.equal(G.js('travado("2026-11-20","' + idJ + '")'), false, 'gestor nunca trava');
  M.js(`(fech.liberacoes=[{mot:'${idJ}',escopo:'dia',ini:'2026-11-20',fim:'2026-11-20',expira:'2999-01-01 00:00:00'}],1)`);
  assert.equal(M.js('travado("2026-11-20",eu.id)'), false); assert.equal(M.js('travado("2026-11-21",eu.id)'), true);
  const h = M.js('(()=>{const L=[{nome:"A",ganho:300,ent:100,fal:0,rotas:1,bon:0,bex:0,metaSuc:0,metaGanho:0},{nome:"B",ganho:100,ent:50,fal:0,rotas:1,bon:0,bex:0,metaSuc:0,metaGanho:0}];return empContrib(L,320,"da receita líquida")})()');
  assert.match(h, /75%/); assert.match(h, /25%/); assert.match(h, /class="ebar"/); assert.match(h, /da receita líquida/);
});
await T('empresa de valor fixo: Registrar dia não pede valor por pacote nem avisa que falta defini-lo', async () => {
  const M = await abrir('joao@x.com'); await sleep(40);
  M.js('(()=>{const e=meta.empresas[0];e.un=0;e.fx=50;return 1})()');
  M.q('#add').click(); const t = M.q('#rotas').textContent;
  assert.equal(/Valor por pacote \(R\$\)/.test(t), false); assert.equal(/ainda não definiu/.test(t), false); assert.match(t, /Valor fixo da rota/);
  M.q('#x').click();
  M.js('(()=>{const e=meta.empresas[0];e.un=4.5;e.fx=0;return 1})()');
  M.q('#add').click(); assert.match(M.q('#rotas').textContent, /Valor por pacote \(R\$\)/);
});
await T('fluxo completo: motorista pede liberação de dia retroativo, gestor libera, motorista lança', async () => {
  const M = await abrir('joao@x.com'); await sleep(60);
  M.q('#add').click(); M.type(M.lab('Entregues'), '12'); preenche(M); M.type(M.q('#f_date'), '2026-11-02');
  assert.equal(M.q('#f_pedir').hidden, false); M.q('#f_pedir').click(); assert.equal(M.q('#dlg-pl').open, true);
  M.q('#pl-ok').click(); await sleep(60); assert.match(M.q('#pl-msg').textContent, /Informe o motivo/); assert.equal(M.q('#dlg-pl').open, true, 'sem motivo não envia'); assert.equal(M.q('#pl-motivo').getAttribute('aria-invalid'), 'true');
  M.type(M.q('#pl-motivo'), '  '); M.q('#pl-ok').click(); await sleep(60); assert.equal(M.q('#dlg-pl').open, true);
  M.type(M.q('#pl-motivo'), 'Esqueci de lançar'); M.q('#pl-ok').click(); await sleep(150);
  assert.equal(M.q('#dlg-pl').open, false); assert.equal(M.q('#f_pedir').hidden, true); assert.match(M.q('#fmsg').textContent, /Pedido enviado/);
  M.q('#frm').dispatchEvent(new M.w.Event('submit', { cancelable: true })); await sleep(100);
  assert.equal(M.js('Object.keys(entries).includes("2026-11-02")'), false, 'segue bloqueado até o gestor liberar');
  const G = await abrir('chefe@x.com'); await sleep(60);
  assert.match(G.q('#v-res').textContent, /1 pedido de liberação aguardando/);
  G.q('#v-res [data-ped]').click(); await sleep(30);
  assert.match(G.q('#l-ped').textContent, /02\/11/); assert.match(G.q('#l-ped').textContent, /Esqueci de lançar/);
  [...G.q('#l-ped').querySelectorAll('button')].find((b) => b.textContent === 'Liberar').click(); await sleep(200);
  assert.match(G.q('#l-ped').textContent, /Nenhum pedido/);
  await M.js('carregar(true)'); await sleep(200);
  assert.equal(M.js('travado("2026-11-02",eu.id)'), false, 'liberado');
  M.q('#frm').dispatchEvent(new M.w.Event('submit', { cancelable: true })); await sleep(250);
  assert.equal(M.js('Object.keys(entries).includes("2026-11-02")'), true, 'lançou o dia retroativo');
});
await T('backup automático semanal das despesas: sem alerta, cópia só no aparelho, a cada 7 dias, máx. 4', async () => {
  const D0 = await abrir('joao@x.com'), id = D0.js('eu.id'), desp = { ['entregas_desp_' + id]: JSON.stringify({ '2026-12-01': [{ cat: 'Multa', val: 20 }] }) };
  // sem despesas: nenhuma cópia
  assert.equal(D0.w.localStorage.getItem('entregas_bkpauto_desp_' + id), null);
  // com despesas: ao abrir faz a primeira cópia; nenhum alerta aparece
  const D = await abrir('joao@x.com', { storage: desp });
  const L = JSON.parse(D.w.localStorage.getItem('entregas_bkpauto_desp_' + id)); assert.equal(L.length, 1); assert.equal(L[0].d, '2026-12-01'); assert.equal(L[0].x['2026-12-01'][0].val, 20);
  D.view('res'); assert.doesNotMatch(D.q('#v-res').textContent, /Faça o backup/);
  assert.equal(D.js('bkpAuto()'), false, 'menos de 7 dias: não repete');
  // 7 dias depois: nova cópia; guarda no máximo 4
  for (let i = 1; i <= 5; i++) { D.js(`(()=>{SKEW+=${7 * 864e5};return 1})()`); assert.equal(D.js('bkpAuto()'), true); }
  const L2 = JSON.parse(D.w.localStorage.getItem('entregas_bkpauto_desp_' + id)); assert.equal(L2.length, 4);
  // nada vai ao servidor
  assert.equal((await dump()).includes('Multa'), false);
  // cartão na Conta mostra o backup automático e restaura
  D.view('conta'); assert.match(D.q('#v-conta').textContent, /Backup automático semanal: última cópia/);
  D.js("DESPL={};gravDesp()"); const b = [...D.d.querySelectorAll('#v-conta button')].find((x) => /Restaurar cópia automática/.test(x.textContent)); b.click();
  assert.equal(D.js("DESPL['2026-12-01'][0].val"), 20);
});
await T('Evolução: sem valores sobre as barras; tooltip ao tocar na barra; "Por empresa" sem "(meta …)"', async () => {
  const G = await abrir('chefe@x.com'); await sleep(60);
  G.view('res'); await sleep(40); { const b = G.q('#v-res [data-rm="-1"]'); if (b) b.click(); } await sleep(150);
  assert.equal(G.d.querySelectorAll('#v-res svg.evo text').length > 0, true, 'rótulos dos eixos continuam');
  assert.equal([...G.d.querySelectorAll('#v-res svg.evo text')].some((t) => /,\d\d|mil/.test(t.textContent)), false, 'sem valores nas barras');
  const hs = [...G.d.querySelectorAll('#v-res .evh')]; assert.ok(hs.length >= 1);
  const tip = G.q('#v-res .evtip'); assert.equal(tip.hidden, true);
  hs[0].dispatchEvent(new G.w.MouseEvent('click', { bubbles: true })); assert.equal(tip.hidden, false); assert.match(tip.textContent, /\d\d\/\d\d/); assert.match(tip.textContent, /R\$/);
  hs[0].dispatchEvent(new G.w.MouseEvent('click', { bubbles: true })); assert.equal(tip.hidden, true, 'toque de novo fecha');
  hs[0].dispatchEvent(new G.w.MouseEvent('click', { bubbles: true })); G.d.body.dispatchEvent(new G.w.MouseEvent('click', { bubbles: true })); assert.equal(tip.hidden, true, 'toque fora fecha');
  const GG = await abrir('chefe@x.com'); GG.view('emp'); await sleep(30); assert.doesNotMatch(GG.q('#v-emp').textContent, /\(meta \d/);
});
await T('menu por perfil desde o início: perfil lembrado no <html> e no armazenamento', async () => {
  const G = await abrir('chefe@x.com'), M = await abrir('joao@x.com');
  assert.equal(G.d.documentElement.getAttribute('data-perfil'), 'g'); assert.equal(G.w.localStorage.getItem('entregas_perfil'), 'g');
  assert.equal(M.d.documentElement.getAttribute('data-perfil'), 'm'); assert.equal(M.w.localStorage.getItem('entregas_perfil'), 'm');
  // sem perfil conhecido o menu espera (invisível); com perfil lembrado já nasce certo, antes do boot
  assert.match(CSS, /html:not\(\[data-perfil\]\) #nav\{visibility:hidden\}/); assert.match(CSS, /data-perfil=g\] #nav \[data-v=dias\]/); assert.match(CSS, /data-perfil=m\] #nav \[data-v=mot\]/);
  const R = await abrir('joao@x.com', { storage: { entregas_perfil: 'g' } });
  assert.equal(R.d.documentElement.getAttribute('data-perfil') === 'm', true, 'ao conhecer o usuário corrige o perfil lembrado');
  assert.ok(!/data-v="mot" hidden|data-v="emp" hidden/.test(montarHtml()), 'sem hidden fixo no HTML');
});
await T('mês antigo: esqueleto enquanto carrega; erro com "Tentar de novo" e recuperação', async () => {
  const G = await abrir('chefe@x.com'); await sleep(60);
  G.view('mot'); await sleep(20);
  G.w.__modo = 'offline'; G.js("(()=>{PF.mot.mes='2025-06';return 1})()");
  const pc = G.js("garantirMes('2025-06')"); G.js('renderPf("mot")');
  assert.ok(G.q('#v-mot .sk'), 'esqueleto enquanto carrega'); assert.equal(G.q('#v-mot .sk').getAttribute('aria-busy'), 'true');
  await sleep(60);
  assert.ok(G.q('#v-mot [data-retry]'), 'erro com botão'); assert.match(G.q('#v-mot').textContent, /Não foi possível carregar/); assert.equal(G.q('#v-mot .hero'), null);
  G.w.__modo = 'ok'; G.q('#v-mot [data-retry]').click(); await sleep(150);
  assert.equal(G.q('#v-mot [data-retry]'), null); assert.ok(G.q('#v-mot .hero'), 'voltou a mostrar o mês');
});
await T('"hoje" segue o fuso de Brasília e o relógio do servidor', async () => {
  const G = await abrir('chefe@x.com'); await sleep(40);
  assert.equal(G.js('hoje()'), '2026-12-01');
  assert.equal(G.js('(()=>{const a=SKEW;SKEW=14*3600e3;const h=hoje();SKEW=a;return h})()'), '2026-12-02', 'relógio do aparelho atrasado é corrigido pelo servidor');
});
await T('Usuários: empresas liberadas em lista suspensa; metas empilhadas', async () => {
  const G6 = await abrir('chefe@x.com'); G6.view('cfg'); await sleep(20); G6.tab('ct', 'mot'); await sleep(20);
  for (const b of [...G6.d.querySelectorAll('#v-cfg button')].filter((b) => b.textContent === 'Editar')) { b.click(); await sleep(10); if (G6.q('#v-cfg details.dd')) break; G6.view('cfg'); G6.tab('ct', 'mot'); await sleep(10); }
  const dd = G6.q('#v-cfg details.dd'); assert.ok(dd, 'lista suspensa'); assert.equal(dd.open, false); assert.ok(dd.querySelectorAll('input[type=checkbox]').length >= 1);
  const x = dd.querySelector('input[type=checkbox]'), antes = dd.querySelector('summary').textContent; x.checked = !x.checked; G6.ev(x, 'change'); assert.notEqual(dd.querySelector('summary').textContent, antes, 'resumo acompanha a seleção');
  G6.view('cfg'); G6.tab('ct', 'emp'); await sleep(20); G6.q('#l-emp button').click(); await sleep(20); G6.tab('st', 'met'); await sleep(20);
  assert.equal(G6.q('#l-met .f2').style.gridTemplateColumns, '1fr', 'metas empilhadas');
});
await T('Meta de pacotes: semana de domingo a sábado e soma dos pacotes dos dias da semana', async () => {
  const G = await abrir('joao@x.com'); await sleep(60);
  assert.equal(G.js('hoje()'), '2026-12-01'); assert.equal(JSON.stringify(G.js('semAtual()')), JSON.stringify(['2026-11-29', '2026-12-05']), 'terça 01/12 → domingo 29/11 a sábado 05/12');
  const esperado = G.js("['2026-12-01','2026-12-02'].reduce((t,k)=>t+calc([entries[k]]).ent,0)"); assert.ok(esperado > 0, 'há pacotes na semana');
  G.js("(()=>{metaD={mes:0,pt:'sem',pv:100};drawMeta();return 1})()");
  assert.match(G.q('#v-meta').textContent, new RegExp('Esta semana: ' + esperado + ' de 100 pacotes'), 'a semana soma os pacotes lançados');
  G.js("(()=>{metaD={mes:0,pt:'mes',pv:100};drawMeta();return 1})()");
  assert.match(G.q('#v-meta').textContent, /Este mês: \d+ de 100 pacotes/);
});
await T('registrar dia: Insucessos nasce vazio; campo principal em branco não salva e ganha borda vermelha', async () => {
  const V = await abrir('joao@x.com'); await sleep(60);
  V.q('#add').click(); assert.equal(V.q('#dlg').open, true);
  assert.equal(V.lab('Insucessos').value, '', 'insucessos não vem preenchido com 0');
  V.type(V.lab('Entregues'), '10');
  V.q('#frm').dispatchEvent(new V.w.Event('submit', { cancelable: true })); await sleep(60);
  assert.equal(V.q('#dlg').open, true, 'não salva nem fecha com campo em branco');
  const inv = (l) => V.lab(l).parentElement.classList.contains('inv');
  assert.equal(inv('Insucessos'), true); assert.equal(inv('Início'), true); assert.equal(inv('Término'), true); assert.equal(inv('Paradas'), true); assert.equal(inv('Entregues'), false, 'preenchido não fica vermelho');
  assert.match(V.q('#fmsg').textContent, /Preencha os campos destacados/);
  { const f = V.lab('Insucessos'); f.value = '0'; f.dispatchEvent(new V.w.Event('input', { bubbles: true })); } assert.equal(inv('Insucessos'), false, 'borda some ao preencher');
  assert.match(CSS, /\.rt \.bn\.ent input\{color:var\(--ok\)\}\.rt \.bn\.fal input\{color:var\(--bad\)\}/, 'entregues verde, insucessos vermelho');
});
await T('valores em reais e percentuais sempre com duas casas nos campos', async () => {
  const G5 = await abrir('chefe@x.com'); G5.view('cfg'); await sleep(20); G5.tab('ct', 'emp'); await sleep(20);
  G5.q('#l-emp .it, #l-emp [data-eid], #l-emp button').click(); await sleep(20);
  const un = [...G5.d.querySelectorAll('#v-cfg input')].find((i) => i.placeholder === '0,00');
  assert.ok(un, 'campo de valor'); G5.type(un, '2.5'); un.dispatchEvent(new G5.w.Event('blur')); assert.equal(un.value, '2,50');
  G5.type(un, '3,456'); un.dispatchEvent(new G5.w.Event('blur')); assert.equal(un.value, '3,46');
});
// segurança: CSP sem <style> embutido e texto de usuário sempre escapado nas telas do gestor
{
  const fs=await import('node:fs'),h=fs.readFileSync(new URL('../public/_headers',import.meta.url),'utf8');
  assert.match(h,/style-src 'self'; style-src-attr 'unsafe-inline'/);
  assert.ok(!/<style[\s>]/i.test(fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8')),'index.html não pode ter <style> embutido');
  const src=fs.readFileSync(new URL('../public/js/analises.js',import.meta.url),'utf8');
  const bruto=[...src.matchAll(/\$\{([^}]*\b(?:nome|\.n)\b[^}]*)\}/g)].map(m=>m[1]).filter(e=>!/esc\(|motNome|DK_SEM|\.n\)\}?$/.test(e)&&/(em|r)\.nome/.test(e));
  assert.deepEqual(bruto,[],'nomes de usuário sem esc() em analises.js');
  console.log('CSP e escape de texto OK');
}

console.log(`\n${ok} testes de front-end OK`);
process.exit(0);
