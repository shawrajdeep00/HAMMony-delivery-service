// Development and integration tests use the same schema as the hosted Worker.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const directory = fileURLToPath(new URL('.', import.meta.url));
export function openDatabase(file = ':memory:') {
  const sqlite = new DatabaseSync(file);
  function transaction(fn) {
    sqlite.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      sqlite.exec('COMMIT');
      return result;
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  }

  // Preview and production share the same ordered schema migrations.
  sqlite.exec('CREATE TABLE IF NOT EXISTS preview_migrations (filename TEXT PRIMARY KEY)');
  const migrations = join(directory, 'drizzle');
  for (const name of readdirSync(migrations)
    .filter((file) => file.endsWith('.sql'))
    .sort()) {
    transaction(() => {
      if (sqlite.prepare('SELECT filename FROM preview_migrations WHERE filename = ?').get(name)) return;
      sqlite.exec(readFileSync(join(migrations, name), 'utf8'));
      sqlite.prepare('INSERT INTO preview_migrations VALUES (?)').run(name);
    });
  }

  const DB = {
    prepare(query) {
      const stmt = sqlite.prepare(query);
      const bound = (...values) => ({
        bind: bound,
        first(column) {
          const row = stmt.get(...values);
          return (column == null ? row : row?.[column]) ?? null;
        },
        all: () => ({ success: true, results: stmt.all(...values), meta: {} }),
        run: () => ({ success: true, results: [], meta: stmt.run(...values) }),
        execute() {
          return stmt.columns().length ? this.all() : this.run();
        },
      });
      return bound();
    },
    batch: (statements) => transaction(() => statements.map((statement) => statement.execute())),
  };
  return { DB, sqlite };
}
