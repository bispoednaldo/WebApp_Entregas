-- Esquema base (idempotente: pode rodar em banco novo ou já existente).
-- Entregas Gerencial · banco D1 (gerado de server/esquema.js)
-- Valores em colunas, uma tabela por assunto. A API cria/migra tudo sozinha na primeira requisição;
-- este arquivo serve de documentação e para criar o banco do zero (wrangler d1 execute entregas --file=schema.sql).

CREATE TABLE IF NOT EXISTS usuarios (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, nome TEXT NOT NULL DEFAULT '',
  gestor INTEGER NOT NULL DEFAULT 0, motorista INTEGER NOT NULL DEFAULT 1,
  veic TEXT NOT NULL DEFAULT '', placa TEXT NOT NULL DEFAULT '', ativo INTEGER NOT NULL DEFAULT 1,
  criado TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE IF NOT EXISTS empresas (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, un REAL NOT NULL DEFAULT 0, fx REAL NOT NULL DEFAULT 0,
  meta_ganho REAL NOT NULL DEFAULT 0, meta_suc REAL NOT NULL DEFAULT 0, ordem INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS empresa_regras (
  empresa_id TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE, ord INTEGER NOT NULL,
  nome TEXT NOT NULL DEFAULT '', dia INTEGER NOT NULL DEFAULT -1, min REAL NOT NULL DEFAULT 0,
  tipo TEXT NOT NULL DEFAULT 'fixo', val REAL NOT NULL DEFAULT 0, modo TEXT NOT NULL DEFAULT 'acum',
  ini TEXT NOT NULL DEFAULT '', fim TEXT NOT NULL DEFAULT '', PRIMARY KEY (empresa_id, ord));

CREATE TABLE IF NOT EXISTS usuario_empresas (
  usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  empresa_id TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE, PRIMARY KEY (usuario_id, empresa_id));

CREATE TABLE IF NOT EXISTS dias (
  usuario_id TEXT NOT NULL REFERENCES usuarios(id), data TEXT NOT NULL,
  ent REAL NOT NULL DEFAULT 0, fal REAL NOT NULL DEFAULT 0, par REAL NOT NULL DEFAULT 0,
  hr REAL NOT NULL DEFAULT 0, ini TEXT NOT NULL DEFAULT '', fim TEXT NOT NULL DEFAULT '',
  bex REAL NOT NULL DEFAULT 0, bon REAL NOT NULL DEFAULT 0, gan REAL NOT NULL DEFAULT 0, un REAL NOT NULL DEFAULT 0,
  atualizado TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (usuario_id, data));

CREATE INDEX IF NOT EXISTS idx_dias_data ON dias(data);

CREATE TABLE IF NOT EXISTS dia_rotas (
  usuario_id TEXT NOT NULL, data TEXT NOT NULL, ord INTEGER NOT NULL,
  nome TEXT NOT NULL DEFAULT '', emp_id TEXT NOT NULL DEFAULT '', emp_nome TEXT NOT NULL DEFAULT '',
  un REAL NOT NULL DEFAULT 0, fx REAL NOT NULL DEFAULT 0, ent REAL NOT NULL DEFAULT 0, fal REAL NOT NULL DEFAULT 0,
  par REAL NOT NULL DEFAULT 0, km REAL NOT NULL DEFAULT 0, bex REAL NOT NULL DEFAULT 0,
  ini TEXT NOT NULL DEFAULT '', fim TEXT NOT NULL DEFAULT '', hr REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (usuario_id, data, ord), FOREIGN KEY (usuario_id, data) REFERENCES dias(usuario_id, data) ON DELETE CASCADE);

CREATE INDEX IF NOT EXISTS idx_rotas_data ON dia_rotas(data);

CREATE TABLE IF NOT EXISTS dia_bonus (
  usuario_id TEXT NOT NULL, data TEXT NOT NULL, ord INTEGER NOT NULL, emp_id TEXT NOT NULL DEFAULT '', val REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (usuario_id, data, ord), FOREIGN KEY (usuario_id, data) REFERENCES dias(usuario_id, data) ON DELETE CASCADE);

CREATE TABLE IF NOT EXISTS auditoria (id INTEGER PRIMARY KEY AUTOINCREMENT, em TEXT NOT NULL DEFAULT (datetime('now')),
  por_id TEXT, por_nome TEXT, alvo_id TEXT, data TEXT, acao TEXT NOT NULL, resumo TEXT, antes TEXT, depois TEXT);

CREATE INDEX IF NOT EXISTS ix_aud_alvo ON auditoria(alvo_id, data);

CREATE INDEX IF NOT EXISTS ix_aud_em ON auditoria(em);

CREATE TABLE IF NOT EXISTS fechamentos (mes TEXT PRIMARY KEY, por_id TEXT, em TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE IF NOT EXISTS liberacoes (id TEXT PRIMARY KEY, mot_id TEXT NOT NULL, escopo TEXT NOT NULL, ini TEXT NOT NULL, fim TEXT NOT NULL,
  por_id TEXT, criada TEXT NOT NULL DEFAULT (datetime('now')), expira TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS ix_lib_mot ON liberacoes(mot_id, ini, fim);

CREATE INDEX IF NOT EXISTS ix_lib_exp ON liberacoes(expira);

CREATE TABLE IF NOT EXISTS pedidos_liberacao (id TEXT PRIMARY KEY, mot_id TEXT NOT NULL, data TEXT NOT NULL, motivo TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'aberto', criado TEXT NOT NULL DEFAULT (datetime('now')), resolvido TEXT);

CREATE UNIQUE INDEX IF NOT EXISTS ix_ped_aberto ON pedidos_liberacao(mot_id, data) WHERE status='aberto';

CREATE INDEX IF NOT EXISTS ix_ped_status ON pedidos_liberacao(status, criado);
