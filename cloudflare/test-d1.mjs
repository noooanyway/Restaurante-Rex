// Local only. Every test gets an isolated database with the same migrations as the Worker.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function createTestD1() {
  const db = new DatabaseSync(':memory:');
  const migrations = [2,3,4,5,6,7,8,9,10,11,12,13].map(n => `migration-${String(n).padStart(3,'0')}.sql`);
  for (const file of ['schema.sql', ...migrations]) {
    db.exec(readFileSync(new URL(file, import.meta.url), 'utf8'));
  }
  const changes = db.prepare('SELECT total_changes() AS count');
  const DB = {
    prepare(sql) {
      const statement = db.prepare(sql);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first(key) {
          const row = statement.get(...args);
          return (key ? row?.[key] : row) ?? null;
        },
        run() { return {success:true, meta:statement.run(...args)}; },
        all() {
          const before = changes.get().count;
          const results = statement.all(...args);
          return {success:true, results, meta:{changes:changes.get().count-before}};
        },
      };
    },
    batch(queries) {
      db.exec('BEGIN');
      try {
        const results = queries.map(query => query.all());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return { db, DB };
}
