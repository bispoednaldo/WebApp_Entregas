import assert from 'node:assert/strict';
import { handle, _manutencao, _limpaLimite } from '../server/api.js';
import { novoD1 } from './d1shim.mjs';
import { criarEmissor } from './jwt.mjs';

// relógio fixo: "hoje" (Brasília) = 2026-12-01; dias anteriores são retroativos para o motorista
const _t0 = Date.now(), _agora = Date.now; Date.now = () => Date.UTC(2026, 11, 1, 15, 0, 0) + (_agora() - _t0);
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
let ok = 0; const T = async (nome, f) => { _limpaLimite(); await f(); ok++; console.log('✓', nome); };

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
  assert.equal(r.j.dia.rotas[0].mot, idJoao); assert.deepEqual(r.j.dia.desp, [], 'servidor ignora despesas'); assert.equal(r.j.dia.bonL[0].m, idJoao); assert.equal(r.j.dia.dep, 0);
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

// ---------- recálculo no servidor, 90 dias, fechamento, histórico ----------
let idCar;
await T('servidor recalcula ganho: motorista não consegue forjar preço, bônus nem ganho', async () => {
  let r = await call('chefe@x.com', 'POST', '/api/usuarios', { email: 'carlos@x.com', nome: 'Carlos', motorista: true, emps: ['ea'] }); idCar = r.j.id;
  const forjado = { rotas: [{ emp: 'ea', un: 99, fx: 77, bex: 500, ent: 80, fal: 0, ini: '08:00', fim: '12:00', hr: 99 }], gan: 99999, bon: 99999, hr: 99, dep: -500, desp: [{ cat: 'Outros', val: -50 }] };
  r = await call('carlos@x.com', 'PUT', `/api/dias/${idCar}/2026-12-02`, forjado); assert.equal(r.s, 200);
  const d = r.j.dia; // 80 × 4,50 + R$ 50 (regra de 70 pacotes), sem bônus manual, horas pelo relógio
  assert.equal(d.rotas[0].un, 4.5); assert.equal(d.rotas[0].fx, 0); assert.equal(d.rotas[0].bex, 0); assert.equal(d.bon, 50); assert.equal(d.gan, 410); assert.equal(d.hr, 4); assert.equal(d.dep, 0);
  r = await call('carlos@x.com', 'PUT', `/api/dias/${idCar}/2026-12-03`, { rotas: [{ emp: 'ea', ent: -30, fal: -1 }] }); assert.equal(r.j.dia.ent, 0); assert.equal(r.j.dia.gan, 0);
});
await T('gestor pode ajustar preço/bônus manual; motorista depois mantém o preço combinado', async () => {
  let r = await call('chefe@x.com', 'PUT', `/api/dias/${idCar}/2026-12-04`, { rotas: [{ emp: 'ea', un: 5, bex: 20, ent: 10, fal: 0 }] });
  assert.equal(r.j.dia.rotas[0].un, 5); assert.equal(r.j.dia.rotas[0].bex, 20); assert.equal(r.j.dia.gan, 70);
  r = await call('carlos@x.com', 'PUT', `/api/dias/${idCar}/2026-12-04`, { rotas: [{ emp: 'ea', un: 1, bex: 999, ent: 12, fal: 1 }] });
  assert.equal(r.j.dia.rotas[0].un, 5); assert.equal(r.j.dia.rotas[0].bex, 20); assert.equal(r.j.dia.gan, 80);
});
await T('boot traz só os últimos 90 dias; meses antigos vêm por /api/dias', async () => {
  assert.equal((await call('chefe@x.com', 'PUT', `/api/dias/${idCar}/2025-01-10`, { rotas: [{ emp: 'ea', ent: 20, fal: 0 }] })).s, 200);
  let b = (await call('chefe@x.com', 'GET', '/api/boot')).j;
  assert.ok(!b.dias.some((d) => d.data === '2025-01-10')); assert.ok(b.meses.includes('2025-01')); assert.ok(b.desde > '2025-01-10');
  const x = (await call('chefe@x.com', 'GET', '/api/dias?de=2025-01-01&ate=2025-01-31')).j.dias; assert.equal(x.length, 1); assert.equal(x[0].data, '2025-01-10');
  assert.equal((await call('chefe@x.com', 'GET', '/api/dias?de=2025-02-01&ate=2025-01-01')).j.erro, 'periodo_invalido');
  assert.equal((await call('chefe@x.com', 'GET', '/api/dias?de=2020-01-01&ate=2026-01-01')).j.erro, 'periodo_grande');
  // motorista só enxerga o próprio histórico
  const m = (await call('joao@x.com', 'GET', '/api/dias?de=2025-01-01&ate=2025-01-31')).j.dias; assert.equal(m.length, 0);
  b = (await call('carlos@x.com', 'GET', '/api/boot')).j; assert.ok(!b.dias.some((d) => d.data === '2025-01-10')); assert.ok(b.meses.includes('2025-01'));
  const c = (await call('carlos@x.com', 'GET', '/api/dias?de=2025-01-01&ate=2025-01-31')).j.dias; assert.equal(c.length, 1);
});
await T('fechamento de mês: motorista bloqueado; gestor segue editando; liberação por dia, semana e mês', async () => {
  assert.equal((await call('carlos@x.com', 'PUT', '/api/fechamento/2026-12', { fechado: true })).j.erro, 'so_gestor');
  assert.equal((await call('chefe@x.com', 'PUT', '/api/fechamento/2026-99', { fechado: true })).j.erro, 'mes_invalido');
  assert.equal((await call('chefe@x.com', 'PUT', '/api/fechamento/2026-12', { fechado: true })).s, 200);
  const pw = (d, ent = 10) => call('carlos@x.com', 'PUT', `/api/dias/${idCar}/${d}`, { rotas: [{ emp: 'ea', ent, fal: 0 }] });
  assert.equal((await pw('2026-12-09')).j.erro, 'mes_fechado'); // quarta-feira
  assert.equal((await call('carlos@x.com', 'DELETE', `/api/dias/${idCar}/2026-12-02`)).j.erro, 'mes_fechado');
  assert.equal((await pw('2026-11-20')).j.erro, 'retroativo'); // mês aberto, mas dia anterior a hoje
  assert.equal((await pw('2026-12-30')).j.erro, 'mes_fechado');
  assert.equal((await call('chefe@x.com', 'PUT', `/api/dias/${idCar}/2026-12-09`, { rotas: [{ emp: 'ea', ent: 5, fal: 0 }] })).s, 200); // gestor edita mês fechado
  // dia
  let r = await call('chefe@x.com', 'POST', '/api/liberacoes', { mot: idCar, escopo: 'dia', data: '2026-12-09' }); assert.equal(r.j.ini, '2026-12-09'); assert.equal(r.j.fim, '2026-12-09');
  assert.equal((await pw('2026-12-09', 7)).s, 200); assert.equal((await pw('2026-12-10')).j.erro, 'mes_fechado');
  // semana (segunda a domingo): 09/12/2026 é quarta → 07/12 a 13/12
  r = await call('chefe@x.com', 'POST', '/api/liberacoes', { mot: idCar, escopo: 'semana', data: '2026-12-09' }); assert.equal(r.j.ini, '2026-12-07'); assert.equal(r.j.fim, '2026-12-13');
  assert.equal((await pw('2026-12-13')).s, 200); assert.equal((await pw('2026-12-14')).j.erro, 'mes_fechado'); assert.equal((await pw('2026-12-06')).j.erro, 'mes_fechado');
  const idSem = r.j.id;
  // mês inteiro, para todos
  r = await call('chefe@x.com', 'POST', '/api/liberacoes', { mot: '*', escopo: 'mes', data: '2026-12-20' }); assert.equal(r.j.ini, '2026-12-01'); assert.equal(r.j.fim, '2026-12-31');
  assert.equal((await pw('2026-12-14')).s, 200); assert.equal((await call('joao@x.com', 'PUT', `/api/dias/${idJoao}/2026-12-20`, dia('ea', 10))).s, 200);
  const idMes = r.j.id;
  // boot informa meses fechados e liberações (motorista vê só as dele/gerais)
  const b = (await call('carlos@x.com', 'GET', '/api/boot')).j; assert.deepEqual(b.fechamento.fechados, ['2026-12']); assert.equal(b.fechamento.liberacoes.length, 3);
  const bg = (await call('chefe@x.com', 'GET', '/api/boot')).j; assert.equal(bg.fechamento.liberacoes.length, 3);
  // revogar volta a bloquear
  for (const id of [idMes, idSem]) assert.equal((await call('chefe@x.com', 'DELETE', '/api/liberacoes/' + id)).s, 200);
  assert.equal((await pw('2026-12-14')).j.erro, 'mes_fechado'); assert.equal((await pw('2026-12-09', 8)).s, 200); // a do dia 09 continua
  assert.equal((await call('chefe@x.com', 'POST', '/api/liberacoes', { mot: 'fantasma', escopo: 'dia', data: '2026-12-09' })).j.erro, 'motorista_inexistente');
  assert.equal((await call('chefe@x.com', 'POST', '/api/liberacoes', { mot: idCar, escopo: 'ano', data: '2026-12-09' })).j.erro, 'escopo_invalido');
  assert.equal((await call('carlos@x.com', 'POST', '/api/liberacoes', { mot: idCar, escopo: 'dia', data: '2026-12-09' })).j.erro, 'so_gestor');
  // liberação vencida não vale
  await env.DB.prepare("UPDATE liberacoes SET expira=datetime('now','-1 day')").run();
  assert.equal((await pw('2026-12-09', 9)).j.erro, 'mes_fechado');
  // reabrir o mês
  assert.equal((await call('chefe@x.com', 'PUT', '/api/fechamento/2026-12', { fechado: false })).s, 200); assert.equal((await pw('2026-12-14')).s, 200);
});
await T('lançamento retroativo: motorista só com liberação do gestor; hoje e futuro seguem livres', async () => {
  const pw = (d) => call('carlos@x.com', 'PUT', `/api/dias/${idCar}/${d}`, { rotas: [{ emp: 'ea', ent: 7, fal: 0 }] });
    assert.equal((await pw('2026-12-01')).s, 200, 'hoje');
  assert.equal((await pw('2026-12-05')).s, 200, 'futuro');
  assert.equal((await pw('2026-11-25')).j.erro, 'retroativo');
  assert.equal((await call('carlos@x.com', 'DELETE', `/api/dias/${idCar}/2026-11-25`)).j.erro, 'retroativo');
  assert.equal((await call('chefe@x.com', 'PUT', `/api/dias/${idCar}/2026-11-25`, { rotas: [{ emp: 'ea', ent: 3, fal: 0 }] })).s, 200, 'gestor lança retroativo');
  assert.equal((await call('chefe@x.com', 'POST', '/api/liberacoes', { mot: idCar, escopo: 'dia', data: '2026-11-25' })).s, 200);
  assert.equal((await pw('2026-11-25')).s, 200, 'liberado');
  assert.equal((await pw('2026-11-24')).j.erro, 'retroativo', 'só o dia liberado');
  assert.equal((await call('joao@x.com', 'PUT', `/api/dias/${idJoao}/2026-11-25`, dia('ea', 5))).j.erro, 'retroativo', 'outro motorista não herda');
});
await T('pedido de liberação: motorista pede, gestor libera ou recusa; /boot traz o "hoje" oficial', async () => {
  const b = (await call('chefe@x.com', 'GET', '/api/boot')).j; assert.equal(b.hoje, '2026-12-01'); assert.ok(b.agora > 0); assert.deepEqual(b.pedidos, []);
  assert.equal((await call('carlos@x.com', 'POST', '/api/pedidos', { data: '2026-12-02' })).j.erro, 'nao_precisa_de_liberacao', 'futuro não precisa');
  assert.equal((await call('chefe@x.com', 'POST', '/api/pedidos', { data: '2026-11-10' })).j.erro, 'so_motorista');
  assert.equal((await call('carlos@x.com', 'POST', '/api/pedidos', { data: '2026-11-10' })).j.erro, 'motivo_obrigatorio', 'motivo é obrigatório');
  assert.equal((await call('carlos@x.com', 'POST', '/api/pedidos', { data: '2026-11-10', motivo: '  ' })).j.erro, 'motivo_obrigatorio');
  let r = await call('carlos@x.com', 'POST', '/api/pedidos', { data: '2026-11-10', motivo: 'Esqueci de lançar' }); assert.equal(r.s, 200); const pid = r.j.id;
  assert.equal((await call('carlos@x.com', 'POST', '/api/pedidos', { data: '2026-11-10', motivo: 'Esqueci de lançar' })).j.repetido, true, 'não duplica pedido aberto');
  assert.equal((await call('carlos@x.com', 'GET', '/api/boot')).j.pedidos.length, 1);
  assert.equal((await call('chefe@x.com', 'GET', '/api/boot')).j.pedidos[0].motivo, 'Esqueci de lançar');
  assert.equal((await call('carlos@x.com', 'POST', `/api/pedidos/${pid}`, { acao: 'liberar' })).j.erro, 'so_gestor');
  assert.equal((await call('chefe@x.com', 'POST', `/api/pedidos/${pid}`, { acao: 'x' })).j.erro, 'acao_invalida');
  assert.equal((await call('chefe@x.com', 'POST', `/api/pedidos/${pid}`, { acao: 'liberar' })).s, 200);
  assert.equal((await call('carlos@x.com', 'PUT', `/api/dias/${idCar}/2026-11-10`, { rotas: [{ emp: 'ea', ent: 4, fal: 0 }] })).s, 200, 'liberado');
  assert.equal((await call('chefe@x.com', 'GET', '/api/boot')).j.pedidos.length, 0);
  r = await call('carlos@x.com', 'POST', '/api/pedidos', { data: '2026-11-11', motivo: 'Sem sinal' }); const p2 = r.j.id;
  assert.equal((await call('chefe@x.com', 'POST', `/api/pedidos/${p2}`, { acao: 'recusar' })).s, 200);
  assert.equal((await call('carlos@x.com', 'GET', '/api/boot')).j.pedidos.find((x) => x.id === p2).status, 'recusado');
  assert.equal((await call('carlos@x.com', 'PUT', `/api/dias/${idCar}/2026-11-11`, { rotas: [{ emp: 'ea', ent: 4, fal: 0 }] })).j.erro, 'retroativo');
  // liberação feita pela tela de liberações também fecha o pedido aberto
  await call('carlos@x.com', 'POST', '/api/pedidos', { data: '2026-11-12', motivo: 'Celular quebrou' });
  await call('chefe@x.com', 'POST', '/api/liberacoes', { mot: idCar, escopo: 'semana', data: '2026-11-12' });
  assert.equal((await call('chefe@x.com', 'GET', '/api/boot')).j.pedidos.length, 0);
});
await T('manutenção apaga o que venceu; /saude (gestor) e erro com identificador', async () => {
  await env.DB.prepare("INSERT INTO liberacoes (id,mot_id,escopo,ini,fim,expira) VALUES ('velha','x','dia','2020-01-01','2020-01-01','2020-01-08 00:00:00')").run();
  await env.DB.prepare("INSERT INTO auditoria (em,acao,resumo) VALUES ('2020-01-01 00:00:00','x','velha')").run();
  await _manutencao(env);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) c FROM liberacoes WHERE id='velha'").first()).c, 0);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) c FROM auditoria WHERE resumo='velha'").first()).c, 0);
  assert.equal((await call('carlos@x.com', 'GET', '/api/saude')).j.erro, 'so_gestor');
  const h = (await call('chefe@x.com', 'GET', '/api/saude')).j; assert.equal(h.ok, true); assert.equal(h.esquema.dias_sem_km, true); assert.equal(h.esquema.dias_sem_json, true); assert.ok(h.linhas.dias >= 1);
  const ruim = { ...env, DB: { prepare() { throw new Error('banco caiu'); }, batch() { throw new Error('banco caiu'); } } };
  const orig = console.error; let log = ''; console.error = (x) => { log += x; };
  const rr = await handle(new Request('https://a.com/api/boot', { headers: { 'cf-access-jwt-assertion': em.emitir('chefe@x.com') } }), ruim); console.error = orig;
  const jr = await rr.json(); assert.equal(rr.status, 500); assert.equal(jr.erro, 'erro_interno'); assert.match(jr.id, /^e[0-9a-f]{10}$/); assert.ok(log.includes(jr.id));
});

await T('histórico de edições: quem, quando, o quê; só gestor vê; reenvio igual não duplica', async () => {
  assert.equal((await call('carlos@x.com', 'GET', '/api/auditoria')).j.erro, 'so_gestor');
  let a = (await call('chefe@x.com', 'GET', `/api/auditoria?mot=${idCar}&data=2026-12-04`)).j.itens;
  assert.equal(a.length, 2); assert.equal(a[0].por_nome, 'Carlos'); assert.match(a[0].resumo, /Editou o dia: .*pacotes 10→12/); assert.equal(a[1].por_nome, 'chefe'); assert.match(a[1].resumo, /Criou o dia: 10 pacotes, ganho R\$ 70,00/);
  assert.ok(a[0].em && a[0].acao === 'dia');
  const n0 = (await call('chefe@x.com', 'GET', '/api/auditoria?limite=200')).j.itens.length;
  await call('carlos@x.com', 'PUT', `/api/dias/${idCar}/2026-12-04`, { rotas: [{ emp: 'ea', ent: 12, fal: 1 }] });
  assert.equal((await call('chefe@x.com', 'GET', '/api/auditoria?limite=200')).j.itens.length, n0);
  const todos = (await call('chefe@x.com', 'GET', '/api/auditoria?limite=200')).j.itens.map((i) => i.acao);
  for (const k of ['fechar', 'reabrir', 'liberar', 'revogar', 'usuario']) assert.ok(todos.includes(k), k);
  const pag = (await call('chefe@x.com', 'GET', '/api/auditoria?limite=3')).j; assert.equal(pag.itens.length, 3); assert.equal(pag.mais, true);
  assert.equal((await call('chefe@x.com', 'GET', `/api/auditoria?antes=${pag.itens[2].id}&limite=1`)).j.itens[0].id < pag.itens[2].id, true);
});
await T('recalcular bônus no servidor registra no histórico', async () => {
  const cfg2 = JSON.parse(JSON.stringify(cfg)); cfg2.empresas[0].regras = [{ dia: -1, min: 70, tipo: 'fixo', val: 80, modo: 'cond' }];
  assert.equal((await call('chefe@x.com', 'PUT', '/api/config', cfg2)).s, 200);
  let r = await call('chefe@x.com', 'POST', '/api/recalcular'); assert.equal(r.s, 200); assert.ok(r.j.alterados >= 1);
  const d = (await call('chefe@x.com', 'GET', '/api/dias?de=2026-12-02&ate=2026-12-02')).j.dias.find((x) => x.mot === idCar).dia; assert.equal(d.bon, 80); assert.equal(d.gan, 440);
  assert.ok((await call('chefe@x.com', 'GET', `/api/auditoria?mot=${idCar}&data=2026-12-02`)).j.itens.some((i) => /Recalculou o bônus/.test(i.resumo)));
  assert.equal((await call('chefe@x.com', 'POST', '/api/recalcular')).j.alterados, 0);
  assert.equal((await call('carlos@x.com', 'POST', '/api/recalcular')).j.erro, 'so_gestor');
  assert.ok((await call('chefe@x.com', 'GET', '/api/auditoria?limite=200')).j.itens.some((i) => i.acao === 'config' && /Empresa A: regras de bônus/.test(i.resumo)));
  assert.equal((await call('chefe@x.com', 'PUT', '/api/config', cfg)).s, 200);
  await call('chefe@x.com', 'POST', '/api/recalcular');
});
await T('limpeza do bloco: remove os dias e o usuário de teste', async () => {
  const ds = [...(await call('chefe@x.com', 'GET', '/api/dias?de=2025-01-01&ate=2025-12-31')).j.dias, ...(await call('chefe@x.com', 'GET', '/api/dias?de=2026-01-01&ate=2026-12-31')).j.dias].filter((x) => x.mot === idCar);
  for (const x of ds) assert.equal((await call('chefe@x.com', 'DELETE', `/api/dias/${idCar}/${x.data}`)).s, 200);
  assert.equal((await call('chefe@x.com', 'DELETE', '/api/usuarios/' + idCar)).s, 200);
  await call('joao@x.com', 'DELETE', `/api/dias/${idJoao}/2026-12-20`);
});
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
await T('despesas nunca ficam no D1 nem chegam ao gestor (dia, boot, /dias, backup, histórico)', async () => {
  await env.DB.prepare("INSERT INTO usuarios (id,email,nome,gestor,motorista,ativo) VALUES ('ug2','g2@x.com','G2',1,0,1)").run();
  const cols = async (t) => (await env.DB.prepare(`PRAGMA table_info(${t})`).all()).results.map((c) => c.name);
  for (const t of ['dias', 'dia_rotas', 'dia_bonus']) { const c = await cols(t); assert.equal(c.some((x) => /desp|^dep$|json|obs/.test(x)), false, 'sem coluna de despesas/json em ' + t); }
  const a = await call('joao@x.com', 'PUT', `/api/dias/${idJoao}/2026-12-09`, { ...dia('ea', 100), dep: 99 });
  assert.equal(a.s, 200); assert.deepEqual(a.j.dia.desp, []); assert.equal(a.j.dia.dep, 0);
  const aud = (await env.DB.prepare('SELECT antes,depois,resumo FROM auditoria').all()).results.map((r) => (r.antes || '') + (r.depois || '') + r.resumo).join('|');
  assert.equal(/"desp":\[\{|despesas/.test(aud), false, 'histórico sem despesas');
  const vistos = [
    (await call('g2@x.com', 'GET', '/api/boot')).j.dias, (await call('joao@x.com', 'GET', '/api/boot')).j.dias,
    (await call('g2@x.com', 'GET', '/api/dias?de=2026-12-01&ate=2026-12-31')).j.dias,
    (await call('g2@x.com', 'GET', '/api/backup')).j.dias,
  ];
  for (const [qi, L] of vistos.entries()) { assert.ok(L.length > 0, 'lista vazia #' + qi); assert.equal(JSON.stringify(L).includes('Multa'), false); L.forEach((d) => { assert.deepEqual(d.dia.desp, []); assert.equal(d.dia.dep, 0); }); }
  // restaurar backup/importar antigo com despesas também não grava
  const bk = (await call('g2@x.com', 'GET', '/api/backup')).j; bk.dias[0].dia.desp = [{ cat: 'Multa', val: 50 }]; bk.dias[0].dia.dep = 50;
  assert.equal((await call('g2@x.com', 'POST', '/api/backup', bk)).s, 200);
  assert.equal(JSON.stringify((await call('g2@x.com', 'GET', '/api/backup')).j).includes('Multa'), false);
  // texto antigo do histórico é limpo na leitura
  await env.DB.prepare("INSERT INTO auditoria (por_id,por_nome,acao,resumo) VALUES ('x','x','dia','Editou o dia: pacotes 1→2; despesas R$ 0,00→R$ 40,00; km 1→2')").run();
  const h = (await call('g2@x.com', 'GET', '/api/auditoria?limite=200')).j.itens.map((i) => i.resumo).join('|');
  assert.equal(h.includes('despesas'), false); assert.match(h, /pacotes 1→2.*km 1→2/);
});

await T('tabelas próprias: empresas, regras, vínculos e o dia em colunas (sem JSON)', async () => {
  const E = (await env.DB.prepare('SELECT id,nome,un,meta_ganho,meta_suc FROM empresas ORDER BY ordem').all()).results;
  assert.deepEqual(E.map((e) => e.id), ['ea', 'eb']); assert.equal(E[0].un, 4.5); assert.equal(E[0].meta_ganho, 5000); assert.equal(E[0].meta_suc, 98);
  const rg = (await env.DB.prepare("SELECT tipo,val,min,modo FROM empresa_regras WHERE empresa_id='ea'").all()).results; assert.equal(rg.length, 1); assert.equal(rg[0].val, 50); assert.equal(rg[0].modo, 'cond');
  assert.deepEqual((await env.DB.prepare('SELECT empresa_id FROM usuario_empresas WHERE usuario_id=?').bind(idJoao).all()).results.map((r) => r.empresa_id), ['ea']);
  const d = await env.DB.prepare("SELECT * FROM dias WHERE usuario_id=? AND data='2026-12-01'").bind(idJoao).first();
  assert.equal(d.ent, 80); assert.equal(d.fal, 2); assert.equal(d.ini, '08:00'); assert.equal(d.hr, 4.5); assert.ok(d.gan > 0);
  const r = (await env.DB.prepare("SELECT * FROM dia_rotas WHERE usuario_id=? AND data='2026-12-01'").bind(idJoao).all()).results;
  assert.equal(r.length, 1); assert.equal(r[0].emp_id, 'ea'); assert.equal(r[0].un, 4.5); assert.equal(r[0].ent, 80);
  const b = (await env.DB.prepare("SELECT * FROM dia_bonus WHERE usuario_id=? AND data='2026-12-01'").bind(idJoao).all()).results;
  assert.equal(b.length, 1); assert.equal(b[0].val, d.bon);
  // regravar o dia troca as linhas filhas (não duplica)
  await call('joao@x.com', 'PUT', `/api/dias/${idJoao}/2026-12-01`, dia('ea', 90));
  assert.equal((await env.DB.prepare("SELECT COUNT(*) c FROM dia_rotas WHERE usuario_id=? AND data='2026-12-01'").bind(idJoao).first()).c, 1);
  assert.equal((await env.DB.prepare("SELECT ent FROM dias WHERE usuario_id=? AND data='2026-12-01'").bind(idJoao).first()).ent, 90);
  // excluir o dia leva as rotas e bônus
  await call('joao@x.com', 'DELETE', `/api/dias/${idJoao}/2026-12-01`);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) c FROM dia_rotas WHERE usuario_id=? AND data='2026-12-01'").bind(idJoao).first()).c, 0);
  await call('joao@x.com', 'PUT', `/api/dias/${idJoao}/2026-12-01`, dia('ea', 80));
});
await T('banco antigo (JSON) é migrado sozinho para as tabelas novas, sem perder dados', async () => {
  const old = novoD1(new URL('./schema_legado.sql', import.meta.url).pathname), e2 = { ...env, DB: old };
  const c = { empresas: [{ id: 'ea', nome: 'Empresa A', un: 4.5, fx: 0, metaGanho: 5000, metaSuc: 98, regras: [{ nome: 'Meta 70', dia: -1, min: 70, tipo: 'fixo', val: 50, modo: 'cond' }, { dia: 6, min: 0, tipo: 'todos', val: 0.5, modo: 'acum', ini: '2026-12-01', fim: '2026-12-31' }] }, { id: 'eb', nome: 'Empresa B', un: 5, regras: [] }] };
  await old.prepare("INSERT INTO config (chave,valor) VALUES ('geral',?)").bind(JSON.stringify(c)).run();
  await old.prepare("INSERT INTO usuarios (id,email,nome,gestor,motorista,emps,ativo) VALUES ('ux','joao@x.com','João',0,1,?,1)").bind(JSON.stringify(['ea', 'fantasma'])).run();
  await old.prepare("INSERT INTO usuarios (id,email,nome,gestor,motorista,emps,ativo) VALUES ('uc','chefe@x.com','Chefe',1,0,'[]',1)").run();
  const dj = { rotas: [{ nome: 'R1', emp: 'ea', en: 'Empresa A', mot: 'ux', mn: 'João', un: 4.5, fx: 0, ent: 80, fal: 2, par: 40, km: 30, bex: 0, ini: '08:00', fim: '12:30', hr: 4.5 }, { nome: 'R2', emp: 'eb', en: 'Empresa B', mot: 'ux', mn: 'João', un: 5, ent: 20, fal: 0, ini: '', fim: '', hr: 1, bex: 5 }],
    ent: 100, fal: 2, par: 40, km: 30, hr: 5.5, ini: '08:00', fim: '12:30', bex: 5, obs: 'texto antigo', desp: [], dep: 0, un: 4.6, bon: 50, gan: 565, bonE: { ea: 50 }, bonL: [{ m: 'ux', e: 'ea', v: 50 }, { m: 'ux', e: 'eb', v: 0 }] };
  await old.prepare("INSERT INTO dias (usuario_id,data,json) VALUES ('ux','2026-12-02',?)").bind(JSON.stringify(dj)).run();
  const r = await handle(new Request('https://app.exemplo.com/api/boot', { headers: { 'cf-access-jwt-assertion': em.emitir('chefe@x.com') } }), e2);
  assert.equal(r.status, 200); const j = await r.json();
  assert.deepEqual(j.config.empresas.map((x) => x.id), ['ea', 'eb']);
  const ea = j.config.empresas[0]; assert.equal(ea.metaGanho, 5000); assert.equal(ea.regras.length, 2); assert.deepEqual(ea.regras[1], { nome: '', dia: 6, min: 0, tipo: 'todos', val: 0.5, modo: 'acum', ini: '2026-12-01', fim: '2026-12-31' });
  assert.deepEqual(j.usuarios.find((u) => u.id === 'ux').emps, ['ea'], 'vínculo inexistente é descartado');
  const d = j.dias[0].dia; assert.equal(j.dias.length, 1); assert.equal(d.ent, 100); assert.equal(d.gan, 565); assert.equal(d.rotas.length, 2); assert.equal(d.rotas[1].bex, 5); assert.equal(d.rotas[0].mot, 'ux');
  assert.deepEqual(d.bonL, dj.bonL); assert.deepEqual(d.bonE, { ea: 50, eb: 0 }); assert.equal(d.obs, '');
  const cols = async (t) => (await old.prepare(`PRAGMA table_info(${t})`).all()).results.map((x) => x.name);
  assert.equal((await cols('dias')).includes('json'), false); assert.equal((await cols('usuarios')).includes('emps'), false);
  assert.equal((await old.prepare('SELECT COUNT(*) c FROM dias_legado_json').first()).c, 1, 'cópia do JSON antigo preservada');
  // mesmas colunas que o schema.sql de um banco novo
  const novo = novoD1(new URL('../schema.sql', import.meta.url).pathname);
  for (const t of ['usuarios', 'empresas', 'empresa_regras', 'usuario_empresas', 'dias', 'dia_rotas', 'dia_bonus']) {
    const a = (await novo.prepare(`PRAGMA table_info(${t})`).all()).results.map((x) => x.name + ':' + x.type).sort();
    const b = (await old.prepare(`PRAGMA table_info(${t})`).all()).results.map((x) => x.name + ':' + x.type).sort();
    assert.deepEqual(b, a, t);
  }
  // segunda requisição: nada a migrar, tudo continua igual
  assert.equal((await (await handle(new Request('https://app.exemplo.com/api/boot', { headers: { 'cf-access-jwt-assertion': em.emitir('chefe@x.com') } }), { ...e2, DB: old })).json()).dias.length, 1);
  // a conta do servidor aceita o dia migrado (recalcula com as regras da tabela)
  const rc = await handle(new Request('https://app.exemplo.com/api/recalcular', { method: 'POST', headers: { 'x-app': '1', 'cf-access-jwt-assertion': em.emitir('chefe@x.com') } }), e2);
  assert.equal(rc.status, 200);
});
await T('banco já migrado com a coluna km em dias: a coluna é removida sozinha', async () => {
  const b = novoD1(new URL('../schema.sql', import.meta.url).pathname), e2 = { ...env, DB: b };
  await b.prepare('ALTER TABLE dias ADD COLUMN km REAL NOT NULL DEFAULT 0').run();
  const r = await handle(new Request('https://app.exemplo.com/api/boot', { headers: { 'cf-access-jwt-assertion': em.emitir('chefe@x.com') } }), e2);
  assert.equal(r.status, 200);
  assert.equal((await b.prepare('PRAGMA table_info(dias)').all()).results.some((c) => c.name === 'km'), false);
  assert.equal((await b.prepare('PRAGMA table_info(dia_rotas)').all()).results.some((c) => c.name === 'km'), true, 'km segue nas rotas');
});
await T('índice por empresa existe (migrations e esquema em runtime)', async () => {
  const ix = (await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_rotas_emp'").all()).results;
  assert.equal(ix.length, 1);
  const fs = await import('node:fs'); const mig = fs.readdirSync(new URL('../migrations/', import.meta.url)).sort();
  assert.deepEqual(mig, ['0001_esquema_base.sql', '0002_indice_rotas_empresa.sql']);
});
await T('limite de escritas: 121ª em 1 min → 429 com retry-after; leitura não conta', async () => {
  let ultimo;
  for (let i = 0; i < 121; i++) ultimo = await handle(new Request('https://app.exemplo.com/api/pedidos', { method: 'POST', headers: { 'x-app': '1', 'content-type': 'application/json', 'cf-access-jwt-assertion': em.emitir('chefe@x.com') }, body: '{}' }), env);
  assert.equal(ultimo.status, 429); assert.equal(ultimo.headers.get('retry-after'), '30');
  assert.equal((await call('chefe@x.com', 'GET', '/api/boot')).s, 200, 'leitura segue livre');
  _limpaLimite();
});
console.log(`\n${ok} testes de servidor OK`);
