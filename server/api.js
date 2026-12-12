// API do Entregas Gerencial (Cloudflare Pages Functions + D1).
// Autenticação: Cloudflare Access (JWT). Autorização: tabela `usuarios`, gerida pelo gestor no app.

const J = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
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

/* ---------------- saneamento ---------------- */
const n = (x) => (isFinite(+x) ? +x : 0);
const idc = (x) => String(x == null ? '' : x).replace(/[^\w-]/g, '').slice(0, 40);
const tm = (x) => (/^\d{1,2}:\d{2}$/.test(x || '') ? x : '');
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const CATS = ['Combustível', 'Alimentação', 'Manutenção', 'Pedágio / Estacionamento', 'Lavagem', 'Multa', 'Outros'];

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
  return { empresas: emps, ganho: n(c.ganho), suc: n(c.suc) || 98 };
}

// `u` = usuário dono do dia. mot/mn são sempre forçados para o dono.
export function cleanDia(v, u) {
  v = v || {};
  const mot = u.id, mn = String(u.nome || u.email || '').slice(0, 40);
  const desp = (Array.isArray(v.desp) ? v.desp : []).slice(0, 60)
    .map((d) => ({ cat: CATS.includes(d && d.cat) ? d.cat : 'Outros', val: n(d && d.val), mot })).filter((d) => d.val > 0);
  const rotas = (Array.isArray(v.rotas) ? v.rotas : []).slice(0, 30).map((r) => ({
    nome: String((r && r.nome) || '').slice(0, 40), emp: idc(r && r.emp), en: String((r && r.en) || '').slice(0, 40),
    mot, mn, un: n(r && r.un), fx: n(r && r.fx), ent: n(r && r.ent), fal: n(r && r.fal), par: n(r && r.par),
    km: n(r && r.km), bex: n(r && r.bex), ini: tm(r && r.ini), fim: tm(r && r.fim), hr: n(r && r.hr),
  }));
  const o = {
    ent: n(v.ent), fal: n(v.fal), par: n(v.par), km: n(v.km), ini: tm(v.ini), fim: tm(v.fim), hr: n(v.hr), bex: n(v.bex),
    bon: n(v.bon), gan: n(v.gan), obs: String(v.obs || '').slice(0, 500),
    dep: desp.length ? desp.reduce((a, d) => a + d.val, 0) : 0, un: n(v.un), rotas, desp,
    bonL: (Array.isArray(v.bonL) ? v.bonL : []).slice(0, 60).map((b) => ({ m: mot, e: idc(b && b.e), v: n(b && b.v) })),
  };
  o.bonE = {}; o.bonL.forEach((b) => { o.bonE[b.e] = (o.bonE[b.e] || 0) + b.v; });
  return o;
}

const MAXBODY = 2 * 1024 * 1024;
async function corpo(request) {
  const t = await request.text();
  if (t.length > MAXBODY) { const e = new Error('grande'); e.http = 413; throw e; }
  try { return JSON.parse(t || '{}'); } catch { const e = new Error('json'); e.http = 400; throw e; }
}

// grava vários dias de uma vez (batch, em blocos: o plano gratuito limita as consultas por requisição)
async function gravarDias(env, lista) {
  const sql = "INSERT INTO dias (usuario_id,data,json) VALUES (?,?,?) ON CONFLICT(usuario_id,data) DO UPDATE SET json=excluded.json, atualizado=datetime('now')";
  for (let i = 0; i < lista.length; i += 40) {
    await env.DB.batch(lista.slice(i, i + 40).map((x) => env.DB.prepare(sql).bind(x.id, x.data, JSON.stringify(x.dia))));
  }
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
const uOut = (r) => ({
  id: r.id, email: r.email, nome: r.nome, gestor: !!r.gestor, motorista: !!r.motorista,
  veic: r.veic, placa: r.placa, emps: JSON.parse(r.emps || '[]'), ativo: !!r.ativo,
});
const novoId = () => 'u' + crypto.randomUUID().replace(/-/g, '').slice(0, 14);
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 120;

async function achar(env, email) {
  let u = await env.DB.prepare('SELECT * FROM usuarios WHERE email=?').bind(email).first();
  if (!u) {
    const ini = String(env.GESTOR_INICIAL || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (ini.includes(email)) {
      const id = novoId();
      await env.DB.prepare('INSERT INTO usuarios (id,email,nome,gestor,motorista,emps,ativo) VALUES (?,?,?,?,?,?,1)')
        .bind(id, email, email.split('@')[0], 1, 0, '[]').run();
      u = await env.DB.prepare('SELECT * FROM usuarios WHERE id=?').bind(id).first();
    }
  }
  return u;
}

const cfgGeral = async (env) => {
  const r = await env.DB.prepare("SELECT valor FROM config WHERE chave='geral'").first();
  try { return cleanConfig(r ? JSON.parse(r.valor) : {}); } catch { return cleanConfig({}); }
};
const gestoresAtivos = async (env) =>
  (await env.DB.prepare('SELECT COUNT(*) c FROM usuarios WHERE gestor=1 AND ativo=1').first()).c;

/* ---------------- roteador ---------------- */
export async function handle(request, env) {
  try {
    if (!env.DB) return erro(500, 'sem_banco');
    const url = new URL(request.url);
    const seg = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    const m = request.method;

    // proteção contra CSRF: escrita exige cabeçalho próprio (navegador não o envia entre sites sem CORS)
    if (m !== 'GET' && request.headers.get('x-app') !== '1') return erro(403, 'csrf');

    let email;
    try { email = await emailDaRequisicao(request, env); }
    catch (e) { return e.config ? erro(500, 'access_nao_configurado') : erro(401, 'nao_autenticado'); }

    const eu = await achar(env, email);
    if (!eu) return erro(403, 'sem_acesso', { email });
    if (!eu.ativo) return erro(403, 'inativo', { email });
    const souG = !!eu.gestor, souM = !!eu.motorista;

    // GET /api/boot -> tudo que o app precisa para abrir
    if (m === 'GET' && seg[0] === 'boot' && seg.length === 1) {
      const cfg = await cfgGeral(env);
      const all = (await env.DB.prepare('SELECT * FROM usuarios ORDER BY nome COLLATE NOCASE').all()).results.map(uOut);
      let usuarios, config, dias;
      if (souG) {
        usuarios = all; config = cfg;
        dias = (await env.DB.prepare('SELECT usuario_id,data,json FROM dias ORDER BY data').all()).results;
      } else {
        const me = all.find((x) => x.id === eu.id);
        usuarios = [{ ...me, email: undefined }];
        // motorista: só as empresas dele e sem metas
        config = { empresas: cfg.empresas.filter((e) => me.emps.includes(e.id)).map((e) => ({ ...e, metaGanho: 0, metaSuc: 0 })), ganho: 0, suc: 0 };
        dias = (await env.DB.prepare('SELECT usuario_id,data,json FROM dias WHERE usuario_id=? ORDER BY data').bind(eu.id).all()).results;
      }
      return J({
        eu: uOut(eu), config, usuarios,
        dias: dias.map((d) => ({ mot: d.usuario_id, data: d.data, dia: JSON.parse(d.json) })),
      });
    }

    // PUT /api/config  (gestor)
    if (seg[0] === 'config' && seg.length === 1 && m === 'PUT') {
      if (!souG) return erro(403, 'so_gestor');
      const c = cleanConfig(await corpo(request));
      await env.DB.prepare("INSERT INTO config (chave,valor) VALUES ('geral',?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor")
        .bind(JSON.stringify(c)).run();
      // remove empresas apagadas das associações dos motoristas
      const ids = c.empresas.map((e) => e.id);
      const us = (await env.DB.prepare('SELECT id,emps FROM usuarios').all()).results;
      for (const u of us) {
        const ant = JSON.parse(u.emps || '[]'), novo = ant.filter((x) => ids.includes(x));
        if (novo.length !== ant.length) await env.DB.prepare('UPDATE usuarios SET emps=? WHERE id=?').bind(JSON.stringify(novo), u.id).run();
      }
      return J({ ok: true, config: c });
    }

    // /api/usuarios (gestor)
    if (seg[0] === 'usuarios') {
      if (!souG) return erro(403, 'so_gestor');
      if (m === 'GET' && seg.length === 1) {
        return J({ usuarios: (await env.DB.prepare('SELECT * FROM usuarios ORDER BY nome COLLATE NOCASE').all()).results.map(uOut) });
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
        await env.DB.prepare('INSERT INTO usuarios (id,email,nome,gestor,motorista,veic,placa,emps,ativo) VALUES (?,?,?,?,?,?,?,?,?)')
          .bind(id, o.email, o.nome, o.gestor, o.motorista, o.veic, o.placa, JSON.stringify(o.emps), o.ativo).run();
        return J({ ok: true, id });
      }
      if (m === 'PUT' && seg.length === 2) {
        const alvo = await env.DB.prepare('SELECT * FROM usuarios WHERE id=?').bind(seg[1]).first();
        if (!alvo) return erro(404, 'nao_encontrado');
        const { o, e } = await campos(); if (e) return e;
        if (o.email !== alvo.email && await env.DB.prepare('SELECT 1 x FROM usuarios WHERE email=? AND id<>?').bind(o.email, alvo.id).first()) return erro(409, 'email_ja_cadastrado');
        if (alvo.id === eu.id && (!o.gestor || !o.ativo)) return erro(400, 'nao_remover_proprio_gestor');
        if (alvo.gestor && alvo.ativo && (!o.gestor || !o.ativo) && (await gestoresAtivos(env)) <= 1) return erro(400, 'ultimo_gestor');
        await env.DB.prepare('UPDATE usuarios SET email=?,nome=?,gestor=?,motorista=?,veic=?,placa=?,emps=?,ativo=? WHERE id=?')
          .bind(o.email, o.nome, o.gestor, o.motorista, o.veic, o.placa, JSON.stringify(o.emps), o.ativo, alvo.id).run();
        return J({ ok: true });
      }
      if (m === 'DELETE' && seg.length === 2) {
        const alvo = await env.DB.prepare('SELECT * FROM usuarios WHERE id=?').bind(seg[1]).first();
        if (!alvo) return erro(404, 'nao_encontrado');
        if (alvo.id === eu.id) return erro(400, 'nao_remover_proprio_gestor');
        const tem = await env.DB.prepare('SELECT COUNT(*) c FROM dias WHERE usuario_id=?').bind(alvo.id).first();
        if (tem.c > 0) return erro(409, 'tem_registros', { dias: tem.c });
        await env.DB.prepare('DELETE FROM usuarios WHERE id=?').bind(alvo.id).run();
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
      if (m === 'DELETE') {
        await env.DB.prepare('DELETE FROM dias WHERE usuario_id=? AND data=?').bind(mid, data).run();
        return J({ ok: true });
      }
      const dia = cleanDia(await corpo(request), dono);
      if (!dia.rotas.length) return erro(400, 'sem_rotas');
      // empresa precisa estar liberada ao motorista (ou já constar no registro salvo)
      const permitidas = JSON.parse(dono.emps || '[]');
      const cfg = await cfgGeral(env), existentes = cfg.empresas.map((e) => e.id);
      const ant = await env.DB.prepare('SELECT json FROM dias WHERE usuario_id=? AND data=?').bind(mid, data).first();
      const jaTinha = ant ? (JSON.parse(ant.json).rotas || []).map((r) => r.emp) : [];
      for (const r of dia.rotas) {
        if (!existentes.includes(r.emp) && !jaTinha.includes(r.emp)) return erro(400, 'empresa_invalida', { emp: r.emp });
        if (!permitidas.includes(r.emp) && !jaTinha.includes(r.emp)) return erro(403, 'empresa_nao_liberada', { emp: r.emp });
      }
      await env.DB.prepare("INSERT INTO dias (usuario_id,data,json,atualizado) VALUES (?,?,?,datetime('now')) ON CONFLICT(usuario_id,data) DO UPDATE SET json=excluded.json, atualizado=excluded.atualizado")
        .bind(mid, data, JSON.stringify(dia)).run();
      return J({ ok: true, dia });
    }

    // /api/backup (gestor)
    if (seg[0] === 'backup' && seg.length === 1) {
      if (!souG) return erro(403, 'so_gestor');
      if (m === 'GET') {
        const us = (await env.DB.prepare('SELECT * FROM usuarios').all()).results;
        const dias = (await env.DB.prepare('SELECT usuario_id,data,json FROM dias ORDER BY data').all()).results;
        const email = Object.fromEntries(us.map((u) => [u.id, u.email]));
        return J({ v: 3, em: new Date().toISOString(), config: await cfgGeral(env), usuarios: us.map(uOut),
          dias: dias.map((d) => ({ email: email[d.usuario_id], data: d.data, dia: JSON.parse(d.json) })) });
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
            cfgAtual = cleanConfig({ empresas: b.m.empresas, ganho: b.m.ganho, suc: b.m.suc });
            await env.DB.prepare("INSERT INTO config (chave,valor) VALUES ('geral',?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").bind(JSON.stringify(cfgAtual)).run();
            emp = cfgAtual.empresas.length;
          }
          const d0 = cfgAtual.empresas[0] || { id: 'padrao', nome: 'Padrão' };
          const lista = [];
          for (const [data, v] of Object.entries(E)) {
            if (!DATA.test(data) || !v || typeof v !== 'object') continue;
            const dia = cleanDia(legado(v, d0.id, d0.nome), dono);
            if (dia.rotas.length) lista.push({ id: dono.id, data, dia });
          }
          await gravarDias(env, lista);
          const qtd = lista.length;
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
            const dia = cleanDia(d.dia, dono);
            if (!dia.rotas.length) { ign++; continue; }
            lista.push({ id: dono.id, data: d.data, dia });
          }
          await gravarDias(env, lista);
          const qtd = lista.length;
          if (b.config && Array.isArray(b.config.empresas) && b.config.empresas.length) {
            await env.DB.prepare("INSERT INTO config (chave,valor) VALUES ('geral',?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").bind(JSON.stringify(cleanConfig(b.config))).run();
          }
          return J({ ok: true, dias: qtd, ignorados: ign });
        }
        return erro(400, 'backup_invalido');
      }
    }

    return erro(404, 'rota_inexistente');
  } catch (e) {
    if (e && e.http) return erro(e.http, e.message);
    console.error(e && e.stack || e);
    return erro(500, 'erro_interno');
  }
}
