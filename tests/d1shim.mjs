// Simula a API do D1 usando o SQLite embutido do Node (apenas para testes locais)
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
export function novoD1(schemaPath) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(schemaPath, 'utf8'));
  const prep = (sql) => {
    let args = [];
    const o = {
      bind(...a) { args = a; return o; },
      async first() { return db.prepare(sql).get(...args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...args) }; },
      async run() { db.prepare(sql).run(...args); return { success: true }; },
    };
    return o;
  };
  return { prepare: prep, batch: async (l) => { const r = []; for (const x of l) r.push(await x.run()); return r; }, _db: db };
}
