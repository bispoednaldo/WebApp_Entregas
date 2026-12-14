-- Entregas Gerencial · banco D1
-- Usuários são cadastrados pelo gestor dentro do app (não no Zero Trust).
CREATE TABLE IF NOT EXISTS usuarios (
  id        TEXT PRIMARY KEY,
  email     TEXT NOT NULL UNIQUE,
  nome      TEXT NOT NULL DEFAULT '',
  gestor    INTEGER NOT NULL DEFAULT 0,
  motorista INTEGER NOT NULL DEFAULT 1,
  veic      TEXT NOT NULL DEFAULT '',
  placa     TEXT NOT NULL DEFAULT '',
  emps      TEXT NOT NULL DEFAULT '[]',   -- JSON: ids das empresas liberadas ao motorista
  ativo     INTEGER NOT NULL DEFAULT 1,
  criado    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS config (
  chave TEXT PRIMARY KEY,                 -- 'geral' = {empresas, ganho, suc}
  valor TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dias (
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  data       TEXT NOT NULL,               -- AAAA-MM-DD
  json       TEXT NOT NULL,
  atualizado TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (usuario_id, data)
);
CREATE INDEX IF NOT EXISTS idx_dias_data ON dias(data);

-- Criadas automaticamente pela API na primeira requisição (CREATE TABLE IF NOT EXISTS); estão aqui só como documentação.
CREATE TABLE IF NOT EXISTS auditoria (
  id INTEGER PRIMARY KEY AUTOINCREMENT, em TEXT NOT NULL DEFAULT (datetime('now')),
  por_id TEXT, por_nome TEXT, alvo_id TEXT, data TEXT, acao TEXT NOT NULL, resumo TEXT, antes TEXT, depois TEXT
);
CREATE INDEX IF NOT EXISTS ix_aud_alvo ON auditoria(alvo_id, data);
CREATE INDEX IF NOT EXISTS ix_aud_em ON auditoria(em);
CREATE TABLE IF NOT EXISTS fechamentos (mes TEXT PRIMARY KEY, por_id TEXT, em TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS liberacoes (
  id TEXT PRIMARY KEY, mot_id TEXT NOT NULL, escopo TEXT NOT NULL, ini TEXT NOT NULL, fim TEXT NOT NULL,
  por_id TEXT, criada TEXT NOT NULL DEFAULT (datetime('now')), expira TEXT NOT NULL
);
