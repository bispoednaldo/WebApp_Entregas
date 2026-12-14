import assert from 'node:assert/strict';
import { handle } from '../server/api.js';
import { novoD1 } from './d1shim.mjs';
import { criarEmissor } from './jwt.mjs';

const TEAM = 'equipe.cloudflareaccess.com', AUD = 'aud123';
const em = criarEmissor(TEAM, AUD);
const realFetch = globalThis.fetch; let jwksHits = 0;
globalThis.fetch = async (u, ...r) => String(u).includes('/cdn-cgi/access/certs') ? (jwksHits++, new Response(JSON.stringify(em.jwks))) : realFetch(u, ...r);

const env = { DB: novoD1(new URL('../schema.sql', import.meta.url).pathname), TEAM_DOMAIN: TEAM, POLICY_AUD: AUD, GESTOR_INICIAL: 'chefe@x.com' };
const call = async (email, method, path, body, hdr = {}) => {
  const h = { 'x-app': '1', 'content-type': 'application/json', ...hdr };
  if (email) h['cf-access-jwt-assertion'] = em.emitir(email);
  const r = await handle(new Request('https://app.exemplo.com' + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined }), env);
  return { s: r.status, j: await r.json() };
};
let ok = 0; const T = async (nome, f) => { await f(); ok++; console.log('✓', nome); };

await T('sem token → 401', async () => assert.equal((await call(null, 'GET', '/api/boot')).s, 401));
await T('token com assinatura de outra chave → 401', async () => {
  const t = em.emitir('chefe@x.com', {}, 'k1', em.outra);
  const r = await handle(new Request('https://a.com/api/boot', { headers: { 'cf-access-jwt-assertion': t } }), env);
  assert.equal(r.status, 401);
});
await T('aud errado / expirado / iss errado → 401', async () => {
  for (const ex of [{ aud: ['outro'] }, { exp: 1 }, { iss: 'https://evil.com' }]) {
    const r = await handle(new Request('https://a.com/api/boot', { headers: { 'cf-access-jwt-assertion': em.emitir('chefe@x.com', ex) } }), env);
    assert.equal(r.status, 401, JSON.stringify(ex));
  }
});
await T('e-mail desconhecido → 403 sem_acesso', async () => { const r = await call('ninguem@x.com', 'GET', '/api/boot'); assert.equal(r.s, 403); assert.equal(r.j.erro, 'sem_acesso'); assert.equal(r.j.email, 'ninguem@x.com'); });
await T('gestor inicial é criado no 1º acesso', async () => { const r = await call('chefe@x.com', 'GET', '/api/boot'); assert.equal(r.s, 200); assert.equal(r.j.eu.gestor, true); assert.equal(r.j.eu.motorista, false); });
await T('JWKS em cache (1 busca)', async () => assert.equal(jwksHits, 1));
await T('escrita sem x-app → 403 csrf', async () => assert.equal((await call('chefe@x.com', 'PUT', '/api/config', {}, { 'x-app': '0' })).j.erro, 'csrf'));

const cfg = { empresas: [
  { id: 'ea', nome: 'Empresa A', un: 4.5, regras: [{ dia: -1, min: 70, tipo: 'fixo', val: 50, modo: 'cond' }], metaGanho: 5000, metaSuc: 98 },
  { id: 'eb', nome: 'Empresa B', un: 5 }], ganho: 9000, suc: 97 };
await T('gestor salva config', async () => { const r = await call('chefe@x.com', 'PUT', '/api/config', cfg); assert.equal(r.s, 200); assert.equal(r.j.config.empresas.length, 2); });

let idJoao, idMaria;
await T('gestor cria motoristas (valida empresa e perfil)', async () => {
  assert.equal((await call('chefe@x.com', 'POST', '/api/usuarios', { email: 'joao@x.com', nome: 'João', motorista: true, emps: [] })).j.erro, 'motorista_sem_empresa');
  assert.equal((await call('chefe@x.com', 'POST', '/api/usuarios', { email: 'invalido', motorista: true, emps: ['ea'] })).j.erro, 'email_invalido');
  assert.equal((await call('chefe@x.com', 'POST', '/api/usuarios', { email: 'z@x.com' })).j.erro, 'sem_perfil');
  let r = await call('chefe@x.com', 'POST', '/api/usuarios', { email: 'JOAO@x.com', nome: 'João', motorista: true, emps: ['ea', 'fantasma'], veic: 'Fiorino', placa: 'abc1d23' }); assert.equal(r.s, 200); idJoao = r.j.id;
  r = await call('chefe@x.com', 'POST', '/api/usuarios', { email: 'maria@x.com', nome: 'Maria', motorista: true, emps: ['eb'] }); idMaria = r.j.id;
  assert.equal((await call('chefe@x.com', 'POST', '/api/usuarios', { email: 'joao@x.com', motorista: true, emps: ['ea'] })).j.erro, 'email_ja_cadastrado');
  const l = (await call('chefe@x.com', 'GET', '/api/usuarios')).j.usuarios.find((u) => u.id === idJoao);
  assert.deepEqual(l.emps, ['ea']); assert.equal(l.placa, 'ABC1D23'); assert.equal(l.email, 'joao@x.com');
});
await T('motorista não acessa rotas de gestor', async () => {
  for (const [m, p, b] of [['GET', '/api/usuarios'], ['PUT', '/api/config', cfg], ['POST', '/api/usuarios', { email: 'a@b.co', gestor: true }], ['GET', '/api/backup'], ['DELETE', '/api/usuarios/' + idMaria]])
    assert.equal((await call('joao@x.com', m, p, b)).j.erro, 'so_gestor', p);
});
const dia = (emp, ent) => ({ rotas: [{ nome: 'R1', emp, en: 'x', mot: 'FORJADO', un: 4.5, ent, fal: 2, ini: '08:00', fim: '12:30' }], desp: [{ cat: 'Combustível', val: 40, mot: 'FORJADO' }, { cat: 'Hack', val: 5 }], gan: ent * 4.5, bonL: [{ m: 'FORJADO', e: emp, v: 0 }], ent });
await T('motorista grava o próprio dia; mot é forçado', async () => {
  const r = await call('joao@x.com', 'PUT', `/api/dias/${idJoao}/2026-12-01`, dia('ea', 80)); assert.equal(r.s, 200);
  assert.equal(r.j.dia.rotas[0].mot, idJoao); assert.equal(r.j.dia.desp[0].mot, idJoao); assert.equal(r.j.dia.desp[1].cat, 'Outros'); assert.equal(r.j.dia.bonL[0].m, idJoao); assert.equal(r.j.dia.dep, 45);
});
await T('motorista não grava para outro nem em empresa não liberada', async () => {
  assert.equal((await call('joao@x.com', 'PUT', `/api/dias/${idMaria}/2026-12-01`, dia('eb', 10))).j.erro, 'so_proprios_dados');
  assert.equal((await call('joao@x.com', 'PUT', `/api/dias/${idJoao}/2026-12-02`, dia('eb', 10))).j.erro, 'empresa_nao_liberada');
  assert.equal((await call('joao@x.com', 'PUT', `/api/dias/${idJoao}/2026-12-02`, dia('xx', 10))).j.erro, 'empresa_invalida');
  assert.equal((await call('joao@x.com', 'PUT', `/api/dias/${idJoao}/2026-13-xx`, dia('ea', 10))).j.erro, 'data_invalida');
  assert.equal((await call('joao@x.com', 'DELETE', `/api/dias/${idMaria}/2026-12-01`)).j.erro, 'so_proprios_dados');
});
await T('gestor grava dia da Maria', async () => { assert.equal((await call('chefe@x.com', 'PUT', `/api/dias/${idMaria}/2026-12-01`, dia('eb', 60))).s, 200); });
await T('boot do motorista: só os dele, sem metas, sem e-mails alheios', async () => {
  const r = (await call('joao@x.com', 'GET', '/api/boot')).j;
  assert.equal(r.dias.length, 1); assert.equal(r.dias[0].mot, idJoao);
  assert.deepEqual(r.config.empresas.map((e) => e.id), ['ea']); assert.equal(r.config.empresas[0].metaGanho, 0); assert.equal(r.config.empresas[0].metaSuc, 98);
  assert.equal(r.usuarios.length, 1); assert.equal(r.usuarios[0].email, undefined); assert.equal(r.eu.gestor, false);
  assert.ok(!JSON.stringify(r).includes('maria@x.com'));
});
await T('boot do gestor: tudo', async () => { const r = (await call('chefe@x.com', 'GET', '/api/boot')).j; assert.equal(r.dias.length, 2); assert.equal(r.usuarios.length, 3); assert.equal(r.config.empresas[0].metaGanho, 5000); });
await T('apagar empresa da config remove associação', async () => {
  await call('chefe@x.com', 'PUT', '/api/config', { ...cfg, empresas: [cfg.empresas[0]] });
  const l = (await call('chefe@x.com', 'GET', '/api/usuarios')).j.usuarios.find((u) => u.id === idMaria); assert.deepEqual(l.emps, []);
  await call('chefe@x.com', 'PUT', '/api/config', cfg); // restaura empresas
  await call('chefe@x.com', 'PUT', '/api/usuarios/' + idMaria, { email: 'maria@x.com', nome: 'Maria', motorista: true, emps: ['eb'] });
});
await T('desativado perde o acesso', async () => {
  assert.equal((await call('chefe@x.com', 'PUT', '/api/usuarios/' + idMaria, { email: 'maria@x.com', nome: 'Maria', motorista: true, emps: ['eb'], ativo: false })).s, 200);
  assert.equal((await call('maria@x.com', 'GET', '/api/boot')).j.erro, 'inativo');
  await call('chefe@x.com', 'PUT', '/api/usuarios/' + idMaria, { email: 'maria@x.com', nome: 'Maria', motorista: true, emps: ['eb'], ativo: true });
  assert.equal((await call('maria@x.com', 'GET', '/api/boot')).s, 200);
});
await T('proteções: último gestor, auto-remoção, excluir com registros', async () => {
  const eu = (await call('chefe@x.com', 'GET', '/api/boot')).j.eu.id;
  assert.equal((await call('chefe@x.com', 'PUT', '/api/usuarios/' + eu, { email: 'chefe@x.com', gestor: false, motorista: true, emps: ['ea'] })).j.erro, 'nao_remover_proprio_gestor');
  assert.equal((await call('chefe@x.com', 'DELETE', '/api/usuarios/' + eu)).j.erro, 'nao_remover_proprio_gestor');
  const r = await call('chefe@x.com', 'DELETE', '/api/usuarios/' + idJoao); assert.equal(r.j.erro, 'tem_registros'); assert.equal(r.j.dias, 1);
});
await T('gestor que também é motorista: promover João a gestor', async () => {
  assert.equal((await call('chefe@x.com', 'PUT', '/api/usuarios/' + idJoao, { email: 'joao@x.com', nome: 'João', gestor: true, motorista: true, emps: ['ea'] })).s, 200);
  const r = (await call('joao@x.com', 'GET', '/api/boot')).j; assert.equal(r.dias.length, 2); assert.equal(r.eu.gestor, true);
  // 2 gestores agora: chefe pode ser rebaixado por João? (não pode a si mesmo, mas João pode)
  assert.equal((await call('joao@x.com', 'PUT', '/api/usuarios/' + (await call('chefe@x.com', 'GET', '/api/boot')).j.eu.id, { email: 'chefe@x.com', gestor: false, motorista: true, emps: ['ea'] })).s, 200);
  assert.equal((await call('chefe@x.com', 'GET', '/api/usuarios')).j.erro, 'so_gestor');
});
await T('backup v3 ida e volta + importação v2', async () => {
  const b = (await call('joao@x.com', 'GET', '/api/backup')).j; assert.equal(b.v, 3); assert.equal(b.dias.length, 2);
  const r = await call('joao@x.com', 'POST', '/api/backup', b); assert.equal(r.j.dias, 2);
  const v2 = { v: 2, e: { '2026-11-05': { rotas: [{ emp: 'ea', ent: 30, un: 4.5 }], gan: 135 }, '2026-11-06': { ent: 40, fal: 1, gan: 230, bon: 50, un: 4.5 }, 'lixo': {} }, m: {} };
  const r2 = await call('joao@x.com', 'POST', '/api/backup', { modo: 'v2', motorista: idMaria, ...v2 }); assert.equal(r2.j.dias, 2);
  const lg = (await call('joao@x.com', 'GET', '/api/boot')).j.dias.find((d) => d.data === '2026-11-06' && d.mot === idMaria).dia;
  assert.equal(lg.rotas.length, 1); assert.equal(lg.rotas[0].emp, 'ea'); assert.equal(lg.bonL[0].v, 50); assert.equal(lg.rotas[0].un, 4.5);
  assert.equal((await call('joao@x.com', 'POST', '/api/backup', { modo: 'v2', motorista: 'nao', ...v2 })).j.erro, 'motorista_inexistente');
});
await T('DEV_EMAIL só vale em localhost', async () => {
  const e2 = { ...env, DEV_EMAIL: 'joao@x.com' };
  let r = await handle(new Request('https://app.exemplo.com/api/boot'), e2); assert.equal(r.status, 401);
  r = await handle(new Request('http://localhost:8788/api/boot'), e2); assert.equal(r.status, 200);
});
await T('config de exemplo não passa por produção', async () => {
  const r = await handle(new Request('https://a.com/api/boot', { headers: { 'cf-access-jwt-assertion': 'a.b.c' } }), { ...env, TEAM_DOMAIN: 'SUA-EQUIPE.cloudflareaccess.com', POLICY_AUD: 'COLE-AQUI' });
  assert.equal(r.status, 500);
});
console.log(`\n${ok} testes de servidor OK`);
