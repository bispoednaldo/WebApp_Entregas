// API do Entregas Gerencial (Cloudflare Pages Functions + D1).
// Autenticação: Cloudflare Access (JWT). Autorização: tabela `usuarios`, gerida pelo gestor no app.
import CALC from '../public/lib/calc.js'; // o mesmo cálculo do app: o servidor refaz a conta ao salvar
import { TABELAS, MIGRAR } from './esquema.js';
import { lerConfig, cmdsConfig, empsDe, mapaEmps, cmdsEmps, cmdsDias, cmdApagarDia, lerDias, lerDia, estavel, blocos } from './repo.js';

const J = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });
const erro = (status, codigo, extra = {}) => J({ erro: codigo, ...extra }, status);

/* ---------------- JWT do Cloudflare Access ---------------- */
const b64u = (s) => {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const dec = (s) => JSON.parse(new TextDecoder().decode(b64u(s)));
const jwksCache = {}; // por team domain: { at, keys }

async function chaves(team, forcar) {
  const c = jwksCache[team];
  if (c && !forcar && Date.now() - c.at < 10 * 60 * 1000) return c.keys;
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error('jwks');
  const j = await r.json();
  jwksCache[team] = { at: Date.now(), keys: j.keys || [] };
  return jwksCache[team].keys;
}

export async function verificarJwt(token, env) {
  const p = String(token || '').split('.');
  if (p.length !== 3) throw new Error('formato');
  const head = dec(p[0]), pay = dec(p[1]);
  if (head.alg !== 'RS256') throw new Error('alg');
  const team = env.TEAM_DOMAIN;
  let ks = await chaves(team, false);
  let jwk = ks.find((k) => k.kid === head.kid);
  if (!jwk) { ks = await chaves(team, true); jwk = ks.find((k) => k.kid === head.kid); }
  if (!jwk) throw new Error('kid');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(p[2]), new TextEncoder().encode(p[0] + '.' + p[1]));
  if (!ok) throw new Error('assinatura');
  const agora = Math.floor(Date.now() / 1000);
  if (!pay.exp || pay.exp < agora) throw new Error('expirado');
  if (pay.nbf && pay.nbf > agora + 60) throw new Error('nbf');
  if (pay.iss !== `https://${team}`) throw new Error('iss');
  const aud = Array.isArray(pay.aud) ? pay.aud : [pay.aud];
  if (!aud.includes(env.POLICY_AUD)) throw new Error('aud');
  const email = String(pay.email || '').trim().toLowerCase();
  if (!email) throw new Error('sem email');
  return email;
}

async function emailDaRequisicao(request, env) {
  // atalho de desenvolvimento: só com DEV_EMAIL definido (.dev.vars) E host local
  const host = new URL(request.url).hostname;
  if (env.DEV_EMAIL && (host === 'localhost' || host === '127.0.0.1')) return String(env.DEV_EMAIL).trim().toLowerCase();
  if (!env.TEAM_DOMAIN || !env.POLICY_AUD || /^(SUA-|COLE-)/.test(env.TEAM_DOMAIN + env.POLICY_AUD)) {
    const e = new Error('config'); e.config = true; throw e;
  }
  const t = request.headers.get('cf-access-jwt-assertion');
  if (!t) throw new Error('sem token');
  return verificarJwt(t, env);
}

/* ---------------- esquema do banco ---------------- */
const prontos = new WeakSet();
const legado_ = async (env) => (await env.DB.prepare('PRAGMA table_info(dias)').all()).results.some((c) => c.name === 'json');
async function garantirEsquema(env) {
  if (prontos.has(env.DB)) return;
  // banco antigo (dias em JSON, empresas em `config`): migra uma vez, numa transação
  if (await legado_(env)) {
    try { await env.DB.batch(MIGRAR.map((q) => env.DB.prepare(q))); }
    catch (e) { if (await legado_(env)) throw e; } // outra requisição migrou primeiro
  }
  await env.DB.batch(TABELAS.map((q) => env.DB.prepare(q)));
  // banco já migrado que ainda tem a coluna `km` em `dias` (o km vive só nas rotas)
  if ((await env.DB.prepare('PRAGMA table_info(dias)').all()).results.some((c) => c.name === 'km')) {
    try { await env.DB.prepare('ALTER TABLE dias DROP COLUMN km').run(); } catch (e) { /* outra requisição removeu primeiro */ }
  }
  prontos.add(env.DB);
}

/* ---------------- datas e textos ---------------- */
const pad2 = (x) => String(x).padStart(2, '0');
const isoD = (d) => d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
const dUTC = (s) => new Date(s + 'T00:00:00Z');
const dataReal = (s) => DATA.test(s || '') && isoD(dUTC(s)) === s;
const dbr = (s) => s.slice(8, 10) + '/' + s.slice(5, 7);
const brl = (x) => 'R$ ' + (+x || 0).toFixed(2).replace('.', ',');
const DIAS_CARGA = 90; // o app abre com os últimos 90 dias; o resto é buscado quando o gestor/motorista escolhe um mês antigo
const corte = () => isoD(new Date(Date.now() - DIAS_CARGA * 864e5));
// período liberado: dia; semana (segunda a domingo); mês inteiro
function faixa(escopo, data) {
  const d = dUTC(data);
  if (escopo === 'dia') return [data, data];
  if (escopo === 'mes') return [isoD(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))), isoD(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)))];
  const a = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 864e5);
  return [isoD(a), isoD(new Date(a.getTime() + 6 * 864e5))];
}

/* ---------------- saneamento ---------------- */
const n = (x) => (isFinite(+x) ? +x : 0);
const idc = (x) => String(x == null ? '' : x).replace(/[^\w-]/g, '').slice(0, 40);
const tm = (x) => (/^\d{1,2}:\d{2}$/.test(x || '') ? x : '');
const DATA = /^\d{4}-\d{2}-\d{2}$/;
// Despesas são do motorista: ficam só no aparelho dele e NUNCA são gravadas nem devolvidas pelo servidor.
// `semDesp` também limpa registros antigos que ainda tenham o campo.
const semDesp = (d) => (d && (d.desp || d.dep) ? { ...d, desp: [], dep: 0 } : d);

export function cleanRegra(r) {
  r = r || {};
  return {
    nome: String(r.nome || '').trim().slice(0, 40),
    dia: isFinite(+r.dia) ? +r.dia : -1, min: n(r.min),
    tipo: ['fixo', 'todos', 'pkg'].includes(r.tipo) ? r.tipo : 'fixo',
    val: n(r.val), modo: r.modo === 'cond' ? 'cond' : 'acum',
    ...(DATA.test(r.ini || '') && DATA.test(r.fim || '') && r.fim >= r.ini ? { ini: r.ini, fim: r.fim } : {}),
  };
}
export function cleanConfig(c) {
  c = c || {};
  const emps = (Array.isArray(c.empresas) ? c.empresas : []).slice(0, 40).map((e, i) => ({
    id: idc(e && e.id) || 'e' + i,
    nome: String((e && e.nome) || 'Empresa ' + (i + 1)).slice(0, 40),
    un: n(e && e.un), fx: n(e && e.fx), metaGanho: n(e && e.metaGanho), metaSuc: n(e && e.metaSuc),
    regras: (Array.isArray(e && e.regras) ? e.regras : []).slice(0, 40).map(cleanRegra),
  }));
  return { empresas: emps };
}

// Restauração de backup / importação do gestor: os valores já foram calculados antes, então são mantidos.
// `u` = usuário dono do dia. mot/mn são sempre forçados para o dono.
export function cleanDiaBackup(v, u) {
  v = v || {};
  const mot = u.id, mn = String(u.nome || u.email || '').slice(0, 40);
  const rotas = (Array.isArray(v.rotas) ? v.rotas : []).slice(0, 30).map((r) => ({
    nome: String((r && r.nome) || '').slice(0, 40), emp: idc(r && r.emp), en: String((r && r.en) || '').slice(0, 40),
    mot, mn, un: n(r && r.un), fx: n(r && r.fx), ent: n(r && r.ent), fal: n(r && r.fal), par: n(r && r.par),
    km: n(r && r.km), bex: n(r && r.bex), ini: tm(r && r.ini), fim: tm(r && r.fim), hr: n(r && r.hr),
  }));
  const o = {
    ent: n(v.ent), fal: n(v.fal), par: n(v.par), km: n(v.km), ini: tm(v.ini), fim: tm(v.fim), hr: n(v.hr), bex: n(v.bex),
    bon: n(v.bon), gan: n(v.gan), obs: '',
    dep: 0, un: n(v.un), rotas, desp: [],
    bonL: (Array.isArray(v.bonL) ? v.bonL : []).slice(0, 60).map((b) => ({ m: mot, e: idc(b && b.e), v: n(b && b.v) })),
  };
  o.bonE = {}; o.bonL.forEach((b) => { o.bonE[b.e] = (o.bonE[b.e] || 0) + b.v; });
  return o;
}

// Gravação ao vivo (PUT /api/dias): o servidor refaz TODAS as contas (horas, bônus, ganho).
// ctx = { data, E: empresas, antigo: registro salvo ou null, restringe: true para motorista }
// Motorista não altera preço por pacote, valor fixo nem bônus manual: vêm da empresa (ou do registro já salvo).
const nn = (x) => Math.min(1e6, Math.max(0, n(x)));
export function cleanDia(v, u, ctx) {
  v = v || {};
  const mot = u.id, mn = String(u.nome || u.email || '').slice(0, 40);
  const E = ctx.E && ctx.E.length ? ctx.E : [{ id: 'padrao', nome: 'Padrão', un: 0, fx: 0, regras: [] }];
  const ant = ctx.antigo && Array.isArray(ctx.antigo.rotas) ? ctx.antigo.rotas : [];
  const rotas = (Array.isArray(v.rotas) ? v.rotas : []).slice(0, 30).map((r, i) => {
    r = r || {};
    const emp = idc(r.emp), em = E.find((x) => x.id === emp);
    let un = nn(r.un), fx = nn(r.fx), bex = ctx.restringe ? nn(r.bex) : Math.min(1e6, Math.max(-1e6, n(r.bex)));
    if (ctx.restringe) {
      const a = ant[i] && idc(ant[i].emp) === emp ? ant[i] : null;
      un = a ? nn(a.un) : em ? nn(em.un) : 0;
      fx = a ? nn(a.fx) : em ? nn(em.fx) : 0;
      bex = a ? n(a.bex) : 0;
    }
    return { nome: String(r.nome || '').slice(0, 40), emp, en: String(r.en || '').slice(0, 40), mot, mn, un, fx, ent: nn(r.ent), fal: nn(r.fal), par: nn(r.par),
      km: nn(r.km), bex, ini: tm(r.ini), fim: tm(r.fim), hr: nn(r.hr) };
  });
  const empNome = (id, r) => ((E.find((x) => x.id === id) || {}).nome) || (r && r.en) || 'Empresa';
  const dia = CALC.montarDia(ctx.data, rotas, [], '', ctx.antigo || null, { E, mdef: mot, empNome, motNome: () => mn });
  delete dia.base;
  return dia;
}

/* ---------------- histórico de edições ---------------- */
function resumoDia(a, b) {
  if (!a && b) return `Criou o dia: ${b.ent} pacotes, ganho ${brl(b.gan)}`;
  if (a && !b) return `Excluiu o dia: ${a.ent} pacotes, ganho ${brl(a.gan)}`;
  const m = [];
  if (a.ent !== b.ent) m.push(`pacotes ${a.ent}→${b.ent}`);
  if (a.fal !== b.fal) m.push(`insucessos ${a.fal}→${b.fal}`);
  if (Math.abs((a.gan || 0) - b.gan) > 0.004) m.push(`ganho ${brl(a.gan)}→${brl(b.gan)}`);
  if (a.hr !== b.hr) m.push(`horas ${a.hr}→${b.hr}`);
  return 'Editou o dia: ' + (m.length ? m.join('; ') : 'ajustes nas rotas');
}
// comando de auditoria (vai junto com a alteração, na mesma transação)
const audCmd = (env, eu, o) => env.DB.prepare('INSERT INTO auditoria (por_id,por_nome,alvo_id,data,acao,resumo,antes,depois) VALUES (?,?,?,?,?,?,?,?)')
  .bind(eu.id, String(eu.nome || eu.email || '').slice(0, 60), o.alvo || null, o.data || null, o.acao, String(o.resumo || '').slice(0, 400),
    o.antes ? JSON.stringify(o.antes) : null, o.depois ? JSON.stringify(o.depois) : null);
async function aud(env, eu, o) {
  try {
    await audCmd(env, eu, o).run();
    if (Math.random() < 0.02) await env.DB.prepare("DELETE FROM auditoria WHERE em < datetime('now','-540 day')").run();
  } catch (e) { console.error('auditoria', e && e.message); }
}
const ROTULO = { un: 'valor por pacote', fx: 'valor fixo', metaGanho: 'meta de ganhos', metaSuc: 'meta de sucesso', nome: 'nome' };
function resumoConfig(a, b) {
  const out = [], am = Object.fromEntries(a.empresas.map((e) => [e.id, e]));
  b.empresas.forEach((e) => {
    const o = am[e.id];
    if (!o) { out.push('nova empresa ' + e.nome); return; }
    const ch = ['nome', 'un', 'fx', 'metaGanho', 'metaSuc'].filter((f) => o[f] !== e[f]).map((f) => `${ROTULO[f]} ${o[f]}→${e[f]}`);
    if (JSON.stringify(o.regras) !== JSON.stringify(e.regras)) ch.push('regras de bônus');
    if (ch.length) out.push(e.nome + ': ' + ch.join(', '));
  });
  a.empresas.forEach((o) => { if (!b.empresas.some((e) => e.id === o.id)) out.push('removeu a empresa ' + o.nome); });
  return out.join(' | ');
}

// hoje no horário de Brasília (UTC-3)
const hojeBR = () => isoD(new Date(Date.now() - 3 * 3600 * 1000));
// motorista só lança/edita dias anteriores a hoje (retroativos) ou de mês fechado se o gestor liberou aquele dia (dia, semana ou mês)
async function bloqueado(env, eu, motId, data) {
  if (eu.gestor) return null;
  const fechado = !!(await env.DB.prepare('SELECT 1 x FROM fechamentos WHERE mes=?').bind(data.slice(0, 7)).first());
  const motivo = fechado ? 'mes_fechado' : data < hojeBR() ? 'retroativo' : null;
  if (!motivo) return null;
  const l = await env.DB.prepare("SELECT 1 x FROM liberacoes WHERE (mot_id=? OR mot_id='*') AND ini<=? AND fim>=? AND expira>datetime('now')").bind(motId, data, data).first();
  return l ? null : motivo;
}

// limpeza leve (no máximo 1x por hora por instância): liberações vencidas há 30 dias, pedidos resolvidos há 90 e auditoria com mais de 2 anos
let ultimaManutencao = 0;
async function manutencao(env) {
  if (Date.now() - ultimaManutencao < 3600e3) return;
  ultimaManutencao = Date.now();
  try {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM liberacoes WHERE expira < datetime('now','-30 day')"),
      env.DB.prepare("DELETE FROM pedidos_liberacao WHERE status<>'aberto' AND criado < datetime('now','-90 day')"),
      env.DB.prepare("DELETE FROM auditoria WHERE em < datetime('now','-730 day')"),
    ]);
  } catch (e) { console.error('manutencao', e && e.message); }
}
export const _manutencao = (env) => { ultimaManutencao = 0; return manutencao(env); }; // gancho para os testes
// libera um dia para um motorista (usado pela tela de liberações e pela resposta a um pedido)
function cmdsLiberar(env, eu, mot, nome, escopo, data) {
  const [ini, fim] = faixa(escopo, data), id = novoId();
  return { ini, fim, id, cmds: [
    env.DB.prepare("INSERT INTO liberacoes (id,mot_id,escopo,ini,fim,por_id,expira) VALUES (?,?,?,?,?,?,datetime('now','+7 day'))").bind(id, mot, escopo, ini, fim, eu.id),
    mot === '*' ? env.DB.prepare("UPDATE pedidos_liberacao SET status='liberado',resolvido=datetime('now') WHERE status='aberto' AND data>=? AND data<=?").bind(ini, fim)
      : env.DB.prepare("UPDATE pedidos_liberacao SET status='liberado',resolvido=datetime('now') WHERE status='aberto' AND mot_id=? AND data>=? AND data<=?").bind(mot, ini, fim),
    audCmd(env, eu, { acao: 'liberar', alvo: mot === '*' ? null : mot, data: ini, resumo: `Liberou a edição ${ini === fim ? 'do dia ' + dbr(ini) : 'de ' + dbr(ini) + ' a ' + dbr(fim)} para ${nome} (vale por 7 dias)` }),
  ] };
}

const MAXBODY = 2 * 1024 * 1024;
async function corpo(request) {
  const t = await request.text();
  if (t.length > MAXBODY) { const e = new Error('grande'); e.http = 413; throw e; }
  try { return JSON.parse(t || '{}'); } catch { const e = new Error('json'); e.http = 400; throw e; }
}

// grava vários dias de uma vez (em blocos: o plano gratuito limita as consultas por requisição)
async function gravarDias(env, lista) {
  for (const parte of blocos(cmdsDias(env, lista), 40)) await env.DB.batch(parte);
}
// registro antigo (sem rotas) vira uma rota única
function legado(v, emp, en) {
  if (Array.isArray(v.rotas) && v.rotas.length) return v;
  const ent = n(v.ent);
  const un = v.un != null ? n(v.un) : ent ? Math.round(((n(v.gan) - n(v.bon) - n(v.bex)) / ent) * 100) / 100 : 0;
  return { ...v, rotas: [{ emp, en, un, ent: v.ent, fal: v.fal, par: v.par, km: v.km, ini: v.ini, fim: v.fim, hr: v.hr, bex: v.bex }],
    bonL: Array.isArray(v.bonL) ? v.bonL : n(v.bon) ? [{ e: emp, v: n(v.bon) }] : [] };
}

/* ---------------- usuários ---------------- */
const uOut = (r, emps) => ({
  id: r.id, email: r.email, nome: r.nome, gestor: !!r.gestor, motorista: !!r.motorista,
  veic: r.veic, placa: r.placa, emps: emps || [], ativo: !!r.ativo,
});
const usuariosOut = async (env) => {
  const m = await mapaEmps(env);
  return (await env.DB.prepare('SELECT * FROM usuarios ORDER BY nome COLLATE NOCASE').all()).results.map((r) => uOut(r, m[r.id]));
};
const perfis = (o) => [o.gestor ? 'gestor' : '', o.motorista ? 'motorista' : ''].filter(Boolean).join(' e ');
const novoId = () => 'u' + crypto.randomUUID().replace(/-/g, '').slice(0, 14);
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 120;

async function achar(env, email) {
  let u = await env.DB.prepare('SELECT * FROM usuarios WHERE email=?').bind(email).first();
  if (!u) {
    const ini = String(env.GESTOR_INICIAL || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (ini.includes(email)) {
      const id = novoId();
      await env.DB.prepare('INSERT INTO usuarios (id,email,nome,gestor,motorista,ativo) VALUES (?,?,?,?,?,1)')
        .bind(id, email, email.split('@')[0], 1, 0).run();
      u = await env.DB.prepare('SELECT * FROM usuarios WHERE id=?').bind(id).first();
    }
  }
  return u;
}

const cfgGeral = (env) => lerConfig(env);
const gestoresAtivos = async (env) =>
  (await env.DB.prepare('SELECT COUNT(*) c FROM usuarios WHERE gestor=1 AND ativo=1').first()).c;

/* ---------------- limite de escritas (por usuário, por instância; freia laço de reenvio ou script, não é cota de negócio) ---------------- */
const LIM_ESCRITAS = 120, LIM_JANELA = 60e3, janelas = new Map();
function estourou(chave) {
  const agora = Date.now(), j = janelas.get(chave) || [];
  const rec = j.filter((t) => agora - t < LIM_JANELA);
  rec.push(agora); janelas.set(chave, rec);
  if (janelas.size > 500) for (const [k, v] of janelas) if (!v.length || agora - v[v.length - 1] > LIM_JANELA) janelas.delete(k);
  return rec.length > LIM_ESCRITAS;
}
export const _limpaLimite = () => janelas.clear(); // gancho para os testes

/* ---------------- roteador ---------------- */
export async function handle(request, env) {
  try {
    if (!env.DB) return erro(500, 'sem_banco');
    await garantirEsquema(env);
    const url = new URL(request.url);
    const seg = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    const m = request.method;

    // proteção contra CSRF: escrita exige cabeçalho próprio (navegador não o envia entre sites sem CORS)
    if (m !== 'GET' && request.headers.get('x-app') !== '1') return erro(403, 'csrf');

    let email;
    try { email = await emailDaRequisicao(request, env); }
    catch (e) { return e.config ? erro(500, 'access_nao_configurado') : erro(401, 'nao_autenticado'); }

    if (m !== 'GET' && estourou(email)) {
      const r = erro(429, 'muitas_requisicoes'); r.headers.set('retry-after', '30'); return r;
    }
    const eu = await achar(env, email);
    if (!eu) return erro(403, 'sem_acesso', { email });
    if (!eu.ativo) return erro(403, 'inativo', { email });
    const souG = !!eu.gestor, souM = !!eu.motorista;

    // GET /api/boot -> tudo que o app precisa para abrir
    if (m === 'GET' && seg[0] === 'boot' && seg.length === 1) {
      const cfg = await cfgGeral(env);
      const all = await usuariosOut(env);
      const cut = corte();
      let usuarios, config, dias, meses, libs;
      if (souG) {
        usuarios = all; config = cfg;
        dias = await lerDias(env, { de: cut });
        meses = (await env.DB.prepare('SELECT DISTINCT substr(data,1,7) m FROM dias ORDER BY m').all()).results;
        libs = (await env.DB.prepare("SELECT * FROM liberacoes WHERE expira>datetime('now') ORDER BY criada DESC").all()).results;
      } else {
        const me = all.find((x) => x.id === eu.id);
        usuarios = [{ ...me, email: undefined }];
        // motorista: só as empresas dele; vê a meta de taxa de sucesso, mas não a meta de ganhos
        config = { empresas: cfg.empresas.filter((e) => me.emps.includes(e.id)).map((e) => ({ ...e, metaGanho: 0 })) };
        dias = await lerDias(env, { mot: eu.id, de: cut });
        meses = (await env.DB.prepare('SELECT DISTINCT substr(data,1,7) m FROM dias WHERE usuario_id=? ORDER BY m').bind(eu.id).all()).results;
        libs = (await env.DB.prepare("SELECT * FROM liberacoes WHERE (mot_id=? OR mot_id='*') AND expira>datetime('now') ORDER BY criada DESC").bind(eu.id).all()).results;
      }
      const fechados = (await env.DB.prepare('SELECT mes FROM fechamentos ORDER BY mes').all()).results.map((x) => x.mes);
      if (souG) await manutencao(env);
      const ped = souG
        ? (await env.DB.prepare("SELECT id,mot_id,data,motivo,criado FROM pedidos_liberacao WHERE status='aberto' ORDER BY criado").all()).results
        : (await env.DB.prepare("SELECT id,mot_id,data,motivo,criado,status FROM pedidos_liberacao WHERE mot_id=? AND (status='aberto' OR resolvido>datetime('now','-7 day')) ORDER BY criado").bind(eu.id).all()).results;
      return J({
        hoje: hojeBR(), agora: Date.now(),
        pedidos: ped.map((x) => ({ id: x.id, mot: x.mot_id, data: x.data, motivo: x.motivo, criado: x.criado, status: x.status || 'aberto' })),
        eu: uOut(eu, (await mapaEmps(env))[eu.id]), config, usuarios, desde: cut, meses: meses.map((x) => x.m),
        fechamento: { fechados, liberacoes: libs.map((l) => ({ id: l.id, mot: l.mot_id, escopo: l.escopo, ini: l.ini, fim: l.fim, expira: l.expira })) },
        dias: dias.map((d) => ({ mot: d.mot, data: d.data, dia: d.dia })),
      });
    }

    // GET /api/dias?de=AAAA-MM-DD&ate=AAAA-MM-DD  (meses fora dos últimos 90 dias, sob demanda)
    if (seg[0] === 'dias' && seg.length === 1 && m === 'GET') {
      const de = url.searchParams.get('de') || '', ate = url.searchParams.get('ate') || '';
      if (!dataReal(de) || !dataReal(ate) || ate < de) return erro(400, 'periodo_invalido');
      if ((dUTC(ate) - dUTC(de)) / 864e5 > 400) return erro(400, 'periodo_grande');
      return J({ dias: (await lerDias(env, { de, ate, mot: souG ? '' : eu.id })).map((d) => ({ mot: d.mot, data: d.data, dia: d.dia })) });
    }

    // PUT /api/config  (gestor)
    if (seg[0] === 'config' && seg.length === 1 && m === 'PUT') {
      if (!souG) return erro(403, 'so_gestor');
      const c = cleanConfig(await corpo(request)), antes = await cfgGeral(env);
      for (const parte of blocos(cmdsConfig(env, c), 40)) await env.DB.batch(parte);
      const rc = resumoConfig(antes, c);
      if (rc) await aud(env, eu, { acao: 'config', resumo: 'Empresas: ' + rc, antes, depois: c });
      return J({ ok: true, config: c });
    }

    // /api/usuarios (gestor)
    if (seg[0] === 'usuarios') {
      if (!souG) return erro(403, 'so_gestor');
      if (m === 'GET' && seg.length === 1) {
        return J({ usuarios: await usuariosOut(env) });
      }
      const campos = async () => {
        const b = await corpo(request);
        const cfg = await cfgGeral(env), ids = cfg.empresas.map((e) => e.id);
        const o = {
          email: String(b.email || '').trim().toLowerCase(),
          nome: String(b.nome || '').trim().slice(0, 60),
          gestor: b.gestor ? 1 : 0, motorista: b.motorista ? 1 : 0,
          veic: String(b.veic || '').trim().slice(0, 40),
          placa: String(b.placa || '').trim().toUpperCase().slice(0, 10),
          emps: (Array.isArray(b.emps) ? b.emps : []).map(idc).filter((x) => ids.includes(x)),
          ativo: b.ativo === false || b.ativo === 0 ? 0 : 1,
        };
        if (!emailOk(o.email)) return { e: erro(400, 'email_invalido') };
        if (!o.gestor && !o.motorista) return { e: erro(400, 'sem_perfil') };
        if (o.motorista && !o.emps.length) return { e: erro(400, 'motorista_sem_empresa') };
        if (!o.nome) o.nome = o.email.split('@')[0];
        return { o };
      };
      if (m === 'POST' && seg.length === 1) {
        const { o, e } = await campos(); if (e) return e;
        if (await env.DB.prepare('SELECT 1 x FROM usuarios WHERE email=?').bind(o.email).first()) return erro(409, 'email_ja_cadastrado');
        const id = novoId();
        await env.DB.batch([
          env.DB.prepare('INSERT INTO usuarios (id,email,nome,gestor,motorista,veic,placa,ativo) VALUES (?,?,?,?,?,?,?,?)')
            .bind(id, o.email, o.nome, o.gestor, o.motorista, o.veic, o.placa, o.ativo),
          ...cmdsEmps(env, id, o.emps)]);
        await aud(env, eu, { acao: 'usuario', alvo: id, resumo: `Cadastrou o usuário ${o.nome} (${perfis(o)})` });
        return J({ ok: true, id });
      }
      if (m === 'PUT' && seg.length === 2) {
        const alvo = await env.DB.prepare('SELECT * FROM usuarios WHERE id=?').bind(seg[1]).first();
        if (!alvo) return erro(404, 'nao_encontrado');
        const { o, e } = await campos(); if (e) return e;
        if (o.email !== alvo.email && await env.DB.prepare('SELECT 1 x FROM usuarios WHERE email=? AND id<>?').bind(o.email, alvo.id).first()) return erro(409, 'email_ja_cadastrado');
        if (alvo.id === eu.id && (!o.gestor || !o.ativo)) return erro(400, 'nao_remover_proprio_gestor');
        if (alvo.gestor && alvo.ativo && (!o.gestor || !o.ativo) && (await gestoresAtivos(env)) <= 1) return erro(400, 'ultimo_gestor');
        const empsAnt = await empsDe(env, alvo.id);
        await env.DB.batch([
          env.DB.prepare('UPDATE usuarios SET email=?,nome=?,gestor=?,motorista=?,veic=?,placa=?,ativo=? WHERE id=?')
            .bind(o.email, o.nome, o.gestor, o.motorista, o.veic, o.placa, o.ativo, alvo.id),
          ...cmdsEmps(env, alvo.id, o.emps)]);
        const ch = [];
        if (alvo.nome !== o.nome) ch.push('nome'); if (alvo.email !== o.email) ch.push('e-mail');
        if (perfis(alvo) !== perfis(o)) ch.push('perfil'); if (!!alvo.ativo !== !!o.ativo) ch.push(o.ativo ? 'reativado' : 'desativado');
        if (JSON.stringify([...empsAnt].sort()) !== JSON.stringify([...o.emps].sort())) ch.push('empresas liberadas');
        if (alvo.veic !== o.veic || alvo.placa !== o.placa) ch.push('veículo/placa');
        if (ch.length) await aud(env, eu, { acao: 'usuario', alvo: alvo.id, resumo: `Alterou o usuário ${o.nome}: ${ch.join(', ')}` });
        return J({ ok: true });
      }
      if (m === 'DELETE' && seg.length === 2) {
        const alvo = await env.DB.prepare('SELECT * FROM usuarios WHERE id=?').bind(seg[1]).first();
        if (!alvo) return erro(404, 'nao_encontrado');
        if (alvo.id === eu.id) return erro(400, 'nao_remover_proprio_gestor');
        const tem = await env.DB.prepare('SELECT COUNT(*) c FROM dias WHERE usuario_id=?').bind(alvo.id).first();
        if (tem.c > 0) return erro(409, 'tem_registros', { dias: tem.c });
        await env.DB.batch([env.DB.prepare('DELETE FROM usuario_empresas WHERE usuario_id=?').bind(alvo.id), env.DB.prepare('DELETE FROM usuarios WHERE id=?').bind(alvo.id)]);
        await aud(env, eu, { acao: 'usuario', alvo: alvo.id, resumo: `Excluiu o usuário ${alvo.nome}` });
        return J({ ok: true });
      }
    }

    // /api/dias/:motorista/:data
    if (seg[0] === 'dias' && seg.length === 3 && (m === 'PUT' || m === 'DELETE')) {
      const [, mid, data] = seg;
      if (!DATA.test(data)) return erro(400, 'data_invalida');
      if (!souG && mid !== eu.id) return erro(403, 'so_proprios_dados');
      const dono = await env.DB.prepare('SELECT * FROM usuarios WHERE id=?').bind(mid).first();
      if (!dono) return erro(404, 'motorista_inexistente');
      if (!dono.motorista) return erro(400, 'usuario_nao_e_motorista');
      const bl = await bloqueado(env, eu, mid, data);
      if (bl) return erro(403, bl, { data });
      const antigo = await lerDia(env, mid, data);
      if (m === 'DELETE') {
        if (antigo) {
          await env.DB.batch([
            ...cmdApagarDia(env, mid, data),
            audCmd(env, eu, { acao: 'dia', alvo: mid, data, resumo: resumoDia(antigo, null), antes: semDesp(antigo) }),
          ]);
        }
        return J({ ok: true });
      }
      const cfg = await cfgGeral(env);
      const dia = cleanDia(await corpo(request), dono, { data, E: cfg.empresas, antigo, restringe: !souG });
      if (!dia.rotas.length) return erro(400, 'sem_rotas');
      // empresa precisa estar liberada ao motorista (ou já constar no registro salvo)
      const permitidas = await empsDe(env, mid), existentes = cfg.empresas.map((e) => e.id);
      const jaTinha = antigo ? (antigo.rotas || []).map((r) => r.emp) : [];
      for (const r of dia.rotas) {
        if (!existentes.includes(r.emp) && !jaTinha.includes(r.emp)) return erro(400, 'empresa_invalida', { emp: r.emp });
        if (!permitidas.includes(r.emp) && !jaTinha.includes(r.emp)) return erro(403, 'empresa_nao_liberada', { emp: r.emp });
      }
      const cmds = cmdsDias(env, [{ id: mid, data, dia }]);
      if (estavel(semDesp(antigo)) !== estavel(dia)) {
        cmds.push(audCmd(env, eu, { acao: 'dia', alvo: mid, data, resumo: resumoDia(antigo, dia), antes: semDesp(antigo), depois: dia }));
      }
      await env.DB.batch(cmds);
      return J({ ok: true, dia });
    }

    // ---- fechamento de mês e liberações (gestor) ----
    // PUT /api/fechamento/:mes  { fechado: true|false }
    if (seg[0] === 'fechamento' && seg.length === 2 && m === 'PUT') {
      if (!souG) return erro(403, 'so_gestor');
      const mes = seg[1];
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return erro(400, 'mes_invalido');
      const b = await corpo(request), fechar = b.fechado !== false;
      const nome = mes.slice(5) + '/' + mes.slice(0, 4);
      if (fechar) {
        await env.DB.batch([env.DB.prepare("INSERT OR REPLACE INTO fechamentos (mes,por_id,em) VALUES (?,?,datetime('now'))").bind(mes, eu.id),
          audCmd(env, eu, { acao: 'fechar', data: mes + '-01', resumo: `Fechou o mês ${nome}` })]);
      } else {
        await env.DB.batch([env.DB.prepare('DELETE FROM fechamentos WHERE mes=?').bind(mes),
          audCmd(env, eu, { acao: 'reabrir', data: mes + '-01', resumo: `Reabriu o mês ${nome}` })]);
      }
      return J({ ok: true });
    }
    // POST /api/pedidos  { data, motivo }  (motorista pede ao gestor a liberação de um dia bloqueado)
    if (seg[0] === 'pedidos' && seg.length === 1 && m === 'POST') {
      if (!souM) return erro(403, 'so_motorista');
      const b = await corpo(request), data = String(b.data || ''), motivo = String(b.motivo || '').trim().slice(0, 200);
      if (!dataReal(data)) return erro(400, 'data_invalida');
      if (!(await bloqueado(env, eu, eu.id, data))) return erro(400, 'nao_precisa_de_liberacao');
      if (motivo.length < 3) return erro(400, 'motivo_obrigatorio');
      const jaTem = await env.DB.prepare("SELECT id FROM pedidos_liberacao WHERE mot_id=? AND data=? AND status='aberto'").bind(eu.id, data).first();
      if (jaTem) return J({ ok: true, id: jaTem.id, repetido: true });
      const id = novoId();
      await env.DB.batch([env.DB.prepare('INSERT INTO pedidos_liberacao (id,mot_id,data,motivo) VALUES (?,?,?,?)').bind(id, eu.id, data, motivo),
        audCmd(env, eu, { acao: 'pedir_liberacao', alvo: eu.id, data, resumo: `Pediu liberação do dia ${dbr(data)}${motivo ? ': ' + motivo : ''}` })]);
      return J({ ok: true, id });
    }
    // POST /api/pedidos/:id  { acao: 'liberar' | 'recusar' }
    if (seg[0] === 'pedidos' && seg.length === 2 && m === 'POST') {
      if (!souG) return erro(403, 'so_gestor');
      const b = await corpo(request), acao = String(b.acao || '');
      if (!['liberar', 'recusar'].includes(acao)) return erro(400, 'acao_invalida');
      const pd = await env.DB.prepare("SELECT * FROM pedidos_liberacao WHERE id=? AND status='aberto'").bind(seg[1]).first();
      if (!pd) return erro(404, 'pedido_inexistente');
      const mot = await env.DB.prepare('SELECT nome FROM usuarios WHERE id=?').bind(pd.mot_id).first();
      if (acao === 'recusar') {
        await env.DB.batch([env.DB.prepare("UPDATE pedidos_liberacao SET status='recusado',resolvido=datetime('now') WHERE id=?").bind(pd.id),
          audCmd(env, eu, { acao: 'recusar_pedido', alvo: pd.mot_id, data: pd.data, resumo: `Recusou o pedido de liberação do dia ${dbr(pd.data)}` })]);
        return J({ ok: true });
      }
      const L = cmdsLiberar(env, eu, pd.mot_id, (mot && mot.nome) || 'motorista', 'dia', pd.data);
      await env.DB.batch(L.cmds);
      return J({ ok: true, ini: L.ini, fim: L.fim, id: L.id });
    }
    // GET /api/saude (gestor): confere banco, esquema e volume de dados
    if (seg[0] === 'saude' && seg.length === 1 && m === 'GET') {
      if (!souG) return erro(403, 'so_gestor');
      const t0 = Date.now();
      const cols = (await env.DB.prepare('PRAGMA table_info(dias)').all()).results.map((c) => c.name);
      const cont = {};
      for (const t of ['usuarios', 'empresas', 'dias', 'dia_rotas', 'auditoria', 'liberacoes', 'pedidos_liberacao']) cont[t] = (await env.DB.prepare(`SELECT COUNT(*) c FROM ${t}`).first()).c;
      return J({ ok: true, banco_ms: Date.now() - t0, esquema: { dias_sem_json: !cols.includes('json'), dias_sem_km: !cols.includes('km') }, linhas: cont, hoje: hojeBR(), versao: 'api-3' });
    }
    // POST /api/liberacoes  { mot: id | '*', escopo: dia|semana|mes, data }
    if (seg[0] === 'liberacoes' && seg.length === 1 && m === 'POST') {
      if (!souG) return erro(403, 'so_gestor');
      const b = await corpo(request), escopo = String(b.escopo || ''), data = String(b.data || ''), mot = String(b.mot || '');
      if (!['dia', 'semana', 'mes'].includes(escopo)) return erro(400, 'escopo_invalido');
      if (!dataReal(data)) return erro(400, 'data_invalida');
      let nome = 'todos os motoristas';
      if (mot !== '*') {
        const d = await env.DB.prepare('SELECT nome FROM usuarios WHERE id=? AND motorista=1').bind(mot).first();
        if (!d) return erro(400, 'motorista_inexistente');
        nome = d.nome;
      }
      const L = cmdsLiberar(env, eu, mot, nome, escopo, data);
      await env.DB.batch(L.cmds);
      const { ini, fim, id } = L;
      return J({ ok: true, id, ini, fim });
    }
    // DELETE /api/liberacoes/:id
    if (seg[0] === 'liberacoes' && seg.length === 2 && m === 'DELETE') {
      if (!souG) return erro(403, 'so_gestor');
      const l = await env.DB.prepare('SELECT * FROM liberacoes WHERE id=?').bind(seg[1]).first();
      if (l) {
        await env.DB.batch([env.DB.prepare('DELETE FROM liberacoes WHERE id=?').bind(l.id),
          audCmd(env, eu, { acao: 'revogar', alvo: l.mot_id === '*' ? null : l.mot_id, data: l.ini, resumo: `Revogou a liberação de ${dbr(l.ini)} a ${dbr(l.fim)}` })]);
      }
      return J({ ok: true });
    }

    // GET /api/auditoria?mot=&data=&antes=&limite=  (gestor)
    if (seg[0] === 'auditoria' && seg.length === 1 && m === 'GET') {
      if (!souG) return erro(403, 'so_gestor');
      const mot = url.searchParams.get('mot') || '', data = url.searchParams.get('data') || '', antes = +url.searchParams.get('antes') || 0;
      const lim = Math.min(200, Math.max(1, +url.searchParams.get('limite') || 50));
      const w = [], a = [];
      if (mot) { w.push('alvo_id=?'); a.push(mot); }
      if (data) { w.push('data=?'); a.push(data); }
      if (antes) { w.push('id<?'); a.push(antes); }
      const r = (await env.DB.prepare(`SELECT id,em,por_id,por_nome,alvo_id,data,acao,resumo FROM auditoria ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY id DESC LIMIT ${lim + 1}`).bind(...a).all()).results;
      return J({ itens: r.slice(0, lim).map((x) => ({ ...x, resumo: String(x.resumo || '').replace(/;? ?despesas R\$[^;|]*/g, '') })), mais: r.length > lim });
    }

    // POST /api/recalcular  (gestor): refaz bônus e ganho de todos os dias com as regras atuais
    if (seg[0] === 'recalcular' && seg.length === 1 && m === 'POST') {
      if (!souG) return erro(403, 'so_gestor');
      const cfg = await cfgGeral(env);
      const us = Object.fromEntries((await env.DB.prepare('SELECT id,nome,email FROM usuarios').all()).results.map((u) => [u.id, u]));
      const rows = await lerDias(env), mudados = [], auds = [];
      for (const r of rows) {
        const a = r.dia;
        if (!Array.isArray(a.rotas) || !a.rotas.length) continue;
        const b = cleanDia(a, us[r.mot], { data: r.data, E: cfg.empresas, antigo: a, restringe: false });
        if (Math.abs(b.gan - (+a.gan || 0)) > 0.004 || estavel(b.bonE) !== estavel(a.bonE)) {
          mudados.push({ id: r.mot, data: r.data, dia: b });
          auds.push(audCmd(env, eu, { acao: 'recalcular', alvo: r.mot, data: r.data, resumo: `Recalculou o bônus: ganho ${brl(a.gan)}→${brl(b.gan)}`, antes: semDesp(a), depois: b }));
        }
      }
      const cmds = [...cmdsDias(env, mudados), ...auds];
      for (let i = 0; i < cmds.length; i += 40) await env.DB.batch(cmds.slice(i, i + 40));
      return J({ ok: true, alterados: mudados.length });
    }

    // /api/backup (gestor)
    if (seg[0] === 'backup' && seg.length === 1) {
      if (!souG) return erro(403, 'so_gestor');
      if (m === 'GET') {
        const us = await usuariosOut(env), dias = await lerDias(env);
        const email = Object.fromEntries(us.map((u) => [u.id, u.email]));
        return J({ v: 3, em: new Date().toISOString(), config: await cfgGeral(env), usuarios: us,
          dias: dias.map((d) => ({ email: email[d.mot], data: d.data, dia: d.dia })) });
      }
      if (m === 'POST') {
        const b = await corpo(request);
        // modo "v2": importa dias de um backup antigo (app de usuário único) para um motorista escolhido
        if (b.modo === 'v2') {
          const dono = await env.DB.prepare('SELECT * FROM usuarios WHERE id=? AND motorista=1').bind(String(b.motorista || '')).first();
          if (!dono) return erro(400, 'motorista_inexistente');
          const E = b.e && typeof b.e === 'object' ? b.e : {};
          let cfgAtual = await cfgGeral(env), emp = 0;
          if (b.m && Array.isArray(b.m.empresas) && b.m.empresas.length && !cfgAtual.empresas.length) {
            cfgAtual = cleanConfig({ empresas: b.m.empresas });
            for (const parte of blocos(cmdsConfig(env, cfgAtual), 40)) await env.DB.batch(parte);
            emp = cfgAtual.empresas.length;
          }
          const d0 = cfgAtual.empresas[0] || { id: 'padrao', nome: 'Padrão' };
          const lista = [];
          for (const [data, v] of Object.entries(E)) {
            if (!DATA.test(data) || !v || typeof v !== 'object') continue;
            const dia = cleanDiaBackup(legado(v, d0.id, d0.nome), dono);
            if (dia.rotas.length) lista.push({ id: dono.id, data, dia });
          }
          await gravarDias(env, lista);
          const qtd = lista.length;
          await aud(env, eu, { acao: 'backup', alvo: dono.id, resumo: `Importou ${qtd} dia(s) de um backup antigo para ${dono.nome}` });
          return J({ ok: true, dias: qtd, empresas: emp });
        }
        // modo v3: restaura dias por e-mail (usuários e empresas já devem existir)
        if (b.v === 3) {
          const us = (await env.DB.prepare('SELECT * FROM usuarios WHERE motorista=1').all()).results;
          const porEmail = Object.fromEntries(us.map((u) => [u.email, u]));
          const lista = []; let ign = 0;
          for (const d of Array.isArray(b.dias) ? b.dias : []) {
            const dono = porEmail[String(d.email || '').toLowerCase()];
            if (!dono || !DATA.test(d.data || '')) { ign++; continue; }
            const dia = cleanDiaBackup(d.dia, dono);
            if (!dia.rotas.length) { ign++; continue; }
            lista.push({ id: dono.id, data: d.data, dia });
          }
          await gravarDias(env, lista);
          const qtd = lista.length;
          await aud(env, eu, { acao: 'backup', resumo: `Restaurou ${qtd} dia(s) de um backup` });
          if (b.config && Array.isArray(b.config.empresas) && b.config.empresas.length) {
            for (const parte of blocos(cmdsConfig(env, cleanConfig(b.config)), 40)) await env.DB.batch(parte);
          }
          return J({ ok: true, dias: qtd, ignorados: ign });
        }
        return erro(400, 'backup_invalido');
      }
    }

    return erro(404, 'rota_inexistente');
  } catch (e) {
    if (e && e.http) return erro(e.http, e.message);
    const id = 'e' + crypto.randomUUID().replace(/-/g, '').slice(0, 10);
    console.error(JSON.stringify({ nivel: 'erro', id, metodo: request.method, rota: new URL(request.url).pathname, msg: e && e.message, pilha: e && e.stack }));
    return erro(500, 'erro_interno', { id });
  }
}
