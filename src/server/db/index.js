import Database from 'better-sqlite3';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

const DB_PATH = process.env.DB_PATH || join(__dirname, '../../../data/agent-calendar.db');

let _db = null;

export function getDb() {
  if (_db) return _db;

  _db = new Database(DB_PATH);
  _db.pragma('journal_mode = WAL');
  _db.pragma('foreign_keys = ON');

  // スキーマ適用 (CREATE TABLE IF NOT EXISTS で冪等)
  const schema = readFileSync(join(__dirname, 'schema.sql'), 'utf-8');
  _db.exec(schema);

  // カラム追加マイグレーション (ALTER TABLE は IF NOT EXISTS 非対応のため try-catch)
  const migrations = [
    "ALTER TABLE calendar_events ADD COLUMN runner TEXT NOT NULL DEFAULT 'claude'",
    "ALTER TABLE calendar_events ADD COLUMN runner_path TEXT",
  ];
  for (const sql of migrations) {
    try {
      _db.prepare(sql).run();
    } catch (err) {
      // カラム既存エラーのみ無視、それ以外は起動失敗として表面化させる
      if (!/duplicate column name/i.test(err.message)) throw err;
    }
  }

  return _db;
}

export default getDb;
