// Acesso ao banco: converte entre as tabelas (colunas) e o formato que o app já usa (objeto do dia / config).
const L = 100; // o D1 aceita no máximo 100 parâmetros por consulta

// INSERT de várias linhas por consulta (respeita o limite de parâmetros)
function multi(env, tabela, cols, linhas, extra = '') {
  const por = Math.max(1, Math.floor(L / cols.length)), out = [];
  for (let i = 0; i < linhas.length; i += por) {
    const parte = linhas.slice(i, i + por);
    out.push(env.DB.prepare(`INSERT INTO ${tabela} (${cols.join(',')}) VALUES ${parte.map(() => '(' + cols.map(() => '?').join(',') + ')').join(',')} ${extra}`).bind(...parte.flat()));
  }
  return out;
}
const ate = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
const nn = (x) => (isFinite(+x) ? +x : 0);

/* ---------------- empresas ---------------- */
export async function lerConfig(env) {
  const [E, R] = await Promise.all([
    env.DB.prepare('SELECT * FROM empresas ORDER BY ordem, nome').all(),
    env.DB.prepare('SELECT * FROM empresa_regras ORDER BY empresa_id, ord').all(),
  ]);
  const regras = {};
  R.results.forEach((r) => {
    (regras[r.empresa_id] || (regras[r.empresa_id] = [])).push({
      nome: r.nome, dia: r.dia, min: r.min, tipo: r.tipo, val: r.val, modo: r.modo, ...(r.ini && r.fim ? { ini: r.ini, fim: r.fim } : {}),
    });
  });
  return { empresas: E.results.map((e) => ({ id: e.id, nome: e.nome, un: e.un, fx: e.fx, metaGanho: e.meta_ganho, metaSuc: e.meta_suc, regras: regras[e.id] || [] })) };
}
// comandos que deixam as tabelas iguais à config recebida
export function cmdsConfig(env, cfg) {
  const ids = cfg.empresas.map((e) => e.id), cmds = [];
  if (ids.length) {
    cmds.push(env.DB.prepare(`DELETE FROM usuario_empresas WHERE empresa_id NOT IN (${ids.map(() => '?').join(',')})`).bind(...ids));
    cmds.push(env.DB.prepare(`DELETE FROM empresa_regras WHERE empresa_id NOT IN (${ids.map(() => '?').join(',')})`).bind(...ids));
    cmds.push(env.DB.prepare(`DELETE FROM empresas WHERE id NOT IN (${ids.map(() => '?').join(',')})`).bind(...ids));
  } else {
    cmds.push(env.DB.prepare('DELETE FROM usuario_empresas'), env.DB.prepare('DELETE FROM empresa_regras'), env.DB.prepare('DELETE FROM empresas'));
  }
  cmds.push(...multi(env, 'empresas', ['id', 'nome', 'un', 'fx', 'meta_ganho', 'meta_suc', 'ordem'],
    cfg.empresas.map((e, i) => [e.id, e.nome, e.un, e.fx, e.metaGanho, e.metaSuc, i]),
    'ON CONFLICT(id) DO UPDATE SET nome=excluded.nome,un=excluded.un,fx=excluded.fx,meta_ganho=excluded.meta_ganho,meta_suc=excluded.meta_suc,ordem=excluded.ordem'));
  ids.forEach((id) => cmds.push(env.DB.prepare('DELETE FROM empresa_regras WHERE empresa_id=?').bind(id)));
  cmds.push(...multi(env, 'empresa_regras', ['empresa_id', 'ord', 'nome', 'dia', 'min', 'tipo', 'val', 'modo', 'ini', 'fim'],
    cfg.empresas.flatMap((e) => e.regras.map((r, i) => [e.id, i, r.nome, r.dia, r.min, r.tipo, r.val, r.modo, r.ini || '', r.fim || '']))));
  return cmds;
}

/* ---------------- usuários x empresas ---------------- */
export async function empsDe(env, uid) {
  return (await env.DB.prepare('SELECT empresa_id FROM usuario_empresas WHERE usuario_id=? ORDER BY empresa_id').bind(uid).all()).results.map((r) => r.empresa_id);
}
export async function mapaEmps(env) {
  const m = {};
  (await env.DB.prepare('SELECT usuario_id,empresa_id FROM usuario_empresas ORDER BY empresa_id').all()).results.forEach((r) => (m[r.usuario_id] || (m[r.usuario_id] = [])).push(r.empresa_id));
  return m;
}
export const cmdsEmps = (env, uid, ids) => [
  env.DB.prepare('DELETE FROM usuario_empresas WHERE usuario_id=?').bind(uid),
  ...multi(env, 'usuario_empresas', ['usuario_id', 'empresa_id'], ids.map((e) => [uid, e])),
];

/* ---------------- dias ---------------- */
const COLS_DIA = ['usuario_id', 'data', 'ent', 'fal', 'par', 'hr', 'ini', 'fim', 'bex', 'bon', 'gan', 'un'];
const SET_DIA = COLS_DIA.slice(2).map((c) => `${c}=excluded.${c}`).join(',') + ",atualizado=datetime('now')";
// lista = [{ id (motorista), data, dia }]; apaga as rotas/bônus antigos desses dias e grava as colunas
export function cmdsDias(env, lista) {
  const cmds = [], porUsuario = {};
  lista.forEach((x) => (porUsuario[x.id] || (porUsuario[x.id] = [])).push(x.data));
  Object.entries(porUsuario).forEach(([uid, datas]) => ate(datas, 90).forEach((ds) => {
    const q = ds.map(() => '?').join(',');
    cmds.push(env.DB.prepare(`DELETE FROM dia_rotas WHERE usuario_id=? AND data IN (${q})`).bind(uid, ...ds));
    cmds.push(env.DB.prepare(`DELETE FROM dia_bonus WHERE usuario_id=? AND data IN (${q})`).bind(uid, ...ds));
  }));
  cmds.push(...multi(env, 'dias', COLS_DIA, lista.map((x) => { const d = x.dia; return [x.id, x.data, nn(d.ent), nn(d.fal), nn(d.par), nn(d.hr), d.ini || '', d.fim || '', nn(d.bex), nn(d.bon), nn(d.gan), nn(d.un)]; }),
    `ON CONFLICT(usuario_id,data) DO UPDATE SET ${SET_DIA}`));
  cmds.push(...multi(env, 'dia_rotas', ['usuario_id', 'data', 'ord', 'nome', 'emp_id', 'emp_nome', 'un', 'fx', 'ent', 'fal', 'par', 'km', 'bex', 'ini', 'fim', 'hr'],
    lista.flatMap((x) => (x.dia.rotas || []).map((r, i) => [x.id, x.data, i, r.nome || '', r.emp || '', r.en || '', nn(r.un), nn(r.fx), nn(r.ent), nn(r.fal), nn(r.par), nn(r.km), nn(r.bex), r.ini || '', r.fim || '', nn(r.hr)]))));
  cmds.push(...multi(env, 'dia_bonus', ['usuario_id', 'data', 'ord', 'emp_id', 'val'],
    lista.flatMap((x) => (x.dia.bonL || []).map((b, i) => [x.id, x.data, i, b.e || '', nn(b.v)]))));
  return cmds;
}
export const cmdApagarDia = (env, uid, data) => [
  env.DB.prepare('DELETE FROM dia_rotas WHERE usuario_id=? AND data=?').bind(uid, data),
  env.DB.prepare('DELETE FROM dia_bonus WHERE usuario_id=? AND data=?').bind(uid, data),
  env.DB.prepare('DELETE FROM dias WHERE usuario_id=? AND data=?').bind(uid, data),
];

// devolve [{ mot, data, dia }] no formato que o app usa (despesas nunca existem no banco)
export async function lerDias(env, { de, ate: ateD, mot } = {}) {
  const f = (p) => { const w = [], a = []; if (mot) { w.push(p + 'usuario_id=?'); a.push(mot); } if (de) { w.push(p + 'data>=?'); a.push(de); } if (ateD) { w.push(p + 'data<=?'); a.push(ateD); } return [w.length ? ' WHERE ' + w.join(' AND ') : '', a]; };
  const [w, a] = f('');
  const [D, R, B] = await Promise.all([
    env.DB.prepare(`SELECT d.*, COALESCE(NULLIF(u.nome,''),u.email) mn FROM dias d JOIN usuarios u ON u.id=d.usuario_id${f('d.')[0]} ORDER BY d.data, d.usuario_id`).bind(...a).all(),
    env.DB.prepare(`SELECT * FROM dia_rotas${w} ORDER BY usuario_id, data, ord`).bind(...a).all(),
    env.DB.prepare(`SELECT * FROM dia_bonus${w} ORDER BY usuario_id, data, ord`).bind(...a).all(),
  ]);
  const idx = {}, out = D.results.map((d) => {
    const dia = { rotas: [], ent: d.ent, fal: d.fal, par: d.par, km: 0, hr: d.hr, ini: d.ini, fim: d.fim, bex: d.bex, obs: '', desp: [], dep: 0, un: d.un, bon: d.bon, bonE: {}, bonL: [], gan: d.gan };
    const o = { mot: d.usuario_id, data: d.data, dia, atualizado: d.atualizado };
    idx[d.usuario_id + '|' + d.data] = { dia, mn: d.mn, mot: d.usuario_id };
    return o;
  });
  R.results.forEach((r) => { const x = idx[r.usuario_id + '|' + r.data]; if (x) x.dia.rotas.push({ nome: r.nome, emp: r.emp_id, en: r.emp_nome, mot: x.mot, mn: x.mn, un: r.un, fx: r.fx, ent: r.ent, fal: r.fal, par: r.par, km: r.km, bex: r.bex, ini: r.ini, fim: r.fim, hr: r.hr }); });
  out.forEach((o) => { o.dia.km = o.dia.rotas.reduce((a, r) => a + (+r.km || 0), 0); }); // km só existe nas rotas
  B.results.forEach((b) => { const x = idx[b.usuario_id + '|' + b.data]; if (x) { x.dia.bonL.push({ m: x.mot, e: b.emp_id, v: b.val }); x.dia.bonE[b.emp_id] = (x.dia.bonE[b.emp_id] || 0) + b.val; } });
  return out;
}
export async function lerDia(env, mot, data) { const r = await lerDias(env, { mot, de: data, ate: data }); return r[0] ? r[0].dia : null; }

// comparação sem depender da ordem das chaves
export const estavel = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((c) => [c, x[c]])) : x));
export { ate as blocos };
