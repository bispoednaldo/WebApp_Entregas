// Esquema do banco (D1/SQLite). Uma tabela por assunto, valores em colunas (sem JSON).
// Banco novo: as tabelas abaixo são criadas sozinhas na primeira requisição.
// Banco antigo (dias com coluna `json`, empresas dentro de `config`): a API migra uma vez, sozinha, dentro de uma transação.
export const TABELAS = [
  `CREATE TABLE IF NOT EXISTS usuarios (
     id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, nome TEXT NOT NULL DEFAULT '',
     gestor INTEGER NOT NULL DEFAULT 0, motorista INTEGER NOT NULL DEFAULT 1,
     veic TEXT NOT NULL DEFAULT '', placa TEXT NOT NULL DEFAULT '', ativo INTEGER NOT NULL DEFAULT 1,
     criado TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS empresas (
     id TEXT PRIMARY KEY, nome TEXT NOT NULL, un REAL NOT NULL DEFAULT 0, fx REAL NOT NULL DEFAULT 0,
     meta_ganho REAL NOT NULL DEFAULT 0, meta_suc REAL NOT NULL DEFAULT 0, ordem INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS empresa_regras (
     empresa_id TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE, ord INTEGER NOT NULL,
     nome TEXT NOT NULL DEFAULT '', dia INTEGER NOT NULL DEFAULT -1, min REAL NOT NULL DEFAULT 0,
     tipo TEXT NOT NULL DEFAULT 'fixo', val REAL NOT NULL DEFAULT 0, modo TEXT NOT NULL DEFAULT 'acum',
     ini TEXT NOT NULL DEFAULT '', fim TEXT NOT NULL DEFAULT '', PRIMARY KEY (empresa_id, ord))`,
  `CREATE TABLE IF NOT EXISTS usuario_empresas (
     usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
     empresa_id TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE, PRIMARY KEY (usuario_id, empresa_id))`,
  `CREATE TABLE IF NOT EXISTS dias (
     usuario_id TEXT NOT NULL REFERENCES usuarios(id), data TEXT NOT NULL,
     ent REAL NOT NULL DEFAULT 0, fal REAL NOT NULL DEFAULT 0, par REAL NOT NULL DEFAULT 0,
     hr REAL NOT NULL DEFAULT 0, ini TEXT NOT NULL DEFAULT '', fim TEXT NOT NULL DEFAULT '',
     bex REAL NOT NULL DEFAULT 0, bon REAL NOT NULL DEFAULT 0, gan REAL NOT NULL DEFAULT 0, un REAL NOT NULL DEFAULT 0,
     atualizado TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (usuario_id, data))`,
  'CREATE INDEX IF NOT EXISTS idx_dias_data ON dias(data)',
  `CREATE TABLE IF NOT EXISTS dia_rotas (
     usuario_id TEXT NOT NULL, data TEXT NOT NULL, ord INTEGER NOT NULL,
     nome TEXT NOT NULL DEFAULT '', emp_id TEXT NOT NULL DEFAULT '', emp_nome TEXT NOT NULL DEFAULT '',
     un REAL NOT NULL DEFAULT 0, fx REAL NOT NULL DEFAULT 0, ent REAL NOT NULL DEFAULT 0, fal REAL NOT NULL DEFAULT 0,
     par REAL NOT NULL DEFAULT 0, km REAL NOT NULL DEFAULT 0, bex REAL NOT NULL DEFAULT 0,
     ini TEXT NOT NULL DEFAULT '', fim TEXT NOT NULL DEFAULT '', hr REAL NOT NULL DEFAULT 0,
     PRIMARY KEY (usuario_id, data, ord), FOREIGN KEY (usuario_id, data) REFERENCES dias(usuario_id, data) ON DELETE CASCADE)`,
  'CREATE INDEX IF NOT EXISTS idx_rotas_data ON dia_rotas(data)',
  // consultas por empresa (Empresas, relatórios filtrados): sem este índice varrem todas as rotas do período
  'CREATE INDEX IF NOT EXISTS idx_rotas_emp ON dia_rotas(emp_id, data)',
  `CREATE TABLE IF NOT EXISTS dia_bonus (
     usuario_id TEXT NOT NULL, data TEXT NOT NULL, ord INTEGER NOT NULL, emp_id TEXT NOT NULL DEFAULT '', val REAL NOT NULL DEFAULT 0,
     PRIMARY KEY (usuario_id, data, ord), FOREIGN KEY (usuario_id, data) REFERENCES dias(usuario_id, data) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS auditoria (id INTEGER PRIMARY KEY AUTOINCREMENT, em TEXT NOT NULL DEFAULT (datetime('now')),
     por_id TEXT, por_nome TEXT, alvo_id TEXT, data TEXT, acao TEXT NOT NULL, resumo TEXT, antes TEXT, depois TEXT)`,
  'CREATE INDEX IF NOT EXISTS ix_aud_alvo ON auditoria(alvo_id, data)',
  'CREATE INDEX IF NOT EXISTS ix_aud_em ON auditoria(em)',
  `CREATE TABLE IF NOT EXISTS fechamentos (mes TEXT PRIMARY KEY, por_id TEXT, em TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS liberacoes (id TEXT PRIMARY KEY, mot_id TEXT NOT NULL, escopo TEXT NOT NULL, ini TEXT NOT NULL, fim TEXT NOT NULL,
     por_id TEXT, criada TEXT NOT NULL DEFAULT (datetime('now')), expira TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS ix_lib_mot ON liberacoes(mot_id, ini, fim)',
  'CREATE INDEX IF NOT EXISTS ix_lib_exp ON liberacoes(expira)',
  // pedido do motorista para lançar/editar um dia retroativo ou de mês fechado; o gestor libera ou recusa
  `CREATE TABLE IF NOT EXISTS pedidos_liberacao (id TEXT PRIMARY KEY, mot_id TEXT NOT NULL, data TEXT NOT NULL, motivo TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL DEFAULT 'aberto', criado TEXT NOT NULL DEFAULT (datetime('now')), resolvido TEXT)`,
  "CREATE UNIQUE INDEX IF NOT EXISTS ix_ped_aberto ON pedidos_liberacao(mot_id, data) WHERE status='aberto'",
  'CREATE INDEX IF NOT EXISTS ix_ped_status ON pedidos_liberacao(status, criado)',
];

const N = (c, p, d = 0) => `COALESCE(json_extract(${c},'${p}'),${d})`;
const T = (c, p) => `COALESCE(json_extract(${c},'${p}'),'')`;
// banco antigo -> novo (tudo em uma transação; o que era JSON vira colunas)
export const MIGRAR = [
  'CREATE TABLE dias_legado_json AS SELECT * FROM dias',
  'DROP INDEX IF EXISTS idx_dias_data',
  'DROP TABLE dias',
  ...TABELAS.filter((q) => /TABLE IF NOT EXISTS (empresas|empresa_regras|usuario_empresas|dias|dia_rotas|dia_bonus)\b|INDEX IF NOT EXISTS idx_(dias|rotas)_data/.test(q)),
  `INSERT OR IGNORE INTO empresas (id,nome,un,fx,meta_ganho,meta_suc,ordem)
     SELECT json_extract(e.value,'$.id'), ${T('e.value', '$.nome')}, ${N('e.value', '$.un')}, ${N('e.value', '$.fx')},
            ${N('e.value', '$.metaGanho')}, ${N('e.value', '$.metaSuc')}, CAST(e.key AS INTEGER)
     FROM config c, json_each(c.valor,'$.empresas') e WHERE c.chave='geral' AND json_extract(e.value,'$.id') IS NOT NULL`,
  `INSERT OR IGNORE INTO empresa_regras (empresa_id,ord,nome,dia,min,tipo,val,modo,ini,fim)
     SELECT json_extract(e.value,'$.id'), CAST(r.key AS INTEGER), ${T('r.value', '$.nome')}, ${N('r.value', '$.dia', -1)}, ${N('r.value', '$.min')},
            COALESCE(json_extract(r.value,'$.tipo'),'fixo'), ${N('r.value', '$.val')}, COALESCE(json_extract(r.value,'$.modo'),'acum'),
            ${T('r.value', '$.ini')}, ${T('r.value', '$.fim')}
     FROM config c, json_each(c.valor,'$.empresas') e, json_each(e.value,'$.regras') r
     WHERE c.chave='geral' AND EXISTS (SELECT 1 FROM empresas x WHERE x.id=json_extract(e.value,'$.id'))`,
  `INSERT OR IGNORE INTO usuario_empresas (usuario_id,empresa_id)
     SELECT u.id, j.value FROM usuarios u, json_each(CASE WHEN json_valid(u.emps) THEN u.emps ELSE '[]' END) j
     WHERE EXISTS (SELECT 1 FROM empresas x WHERE x.id=j.value)`,
  `INSERT OR IGNORE INTO dias (usuario_id,data,ent,fal,par,hr,ini,fim,bex,bon,gan,un,atualizado)
     SELECT usuario_id,data, ${N('json', '$.ent')}, ${N('json', '$.fal')}, ${N('json', '$.par')}, ${N('json', '$.hr')},
            ${T('json', '$.ini')}, ${T('json', '$.fim')}, ${N('json', '$.bex')}, ${N('json', '$.bon')}, ${N('json', '$.gan')}, ${N('json', '$.un')}, atualizado
     FROM dias_legado_json WHERE json_valid(json)`,
  `INSERT OR IGNORE INTO dia_rotas (usuario_id,data,ord,nome,emp_id,emp_nome,un,fx,ent,fal,par,km,bex,ini,fim,hr)
     SELECT d.usuario_id, d.data, CAST(r.key AS INTEGER), ${T('r.value', '$.nome')}, ${T('r.value', '$.emp')}, ${T('r.value', '$.en')},
            ${N('r.value', '$.un')}, ${N('r.value', '$.fx')}, ${N('r.value', '$.ent')}, ${N('r.value', '$.fal')}, ${N('r.value', '$.par')}, ${N('r.value', '$.km')},
            ${N('r.value', '$.bex')}, ${T('r.value', '$.ini')}, ${T('r.value', '$.fim')}, ${N('r.value', '$.hr')}
     FROM dias_legado_json d, json_each(d.json,'$.rotas') r WHERE json_valid(d.json)`,
  `INSERT OR IGNORE INTO dia_bonus (usuario_id,data,ord,emp_id,val)
     SELECT d.usuario_id, d.data, CAST(b.key AS INTEGER), ${T('b.value', '$.e')}, ${N('b.value', '$.v')}
     FROM dias_legado_json d, json_each(d.json,'$.bonL') b WHERE json_valid(d.json)`,
  'ALTER TABLE usuarios DROP COLUMN emps',
];
