import * as SQLite from 'expo-sqlite';

const DB_NAME = 'emi_reminder.db';

let dbInstance: SQLite.SQLiteDatabase | null = null;
let initPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) {
    return dbInstance;
  }
  if (!initPromise) {
    initPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await initializeSchema(db);
      dbInstance = db;
      return db;
    })();
  }
  return initPromise;
}

async function initializeSchema(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS installments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      loan_id INTEGER NOT NULL DEFAULT 1,
      instl_no INTEGER NOT NULL,
      due_date TEXT NOT NULL,
      opening_principal REAL NOT NULL,
      instl_amt REAL NOT NULL,
      principal REAL NOT NULL,
      interest REAL NOT NULL,
      closing_principal REAL NOT NULL,
      total_amt_due REAL NOT NULL,
      rate REAL,
      instl_type TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('PRINCIPAL', 'INTEREST', 'MIXED')),
      paid INTEGER NOT NULL DEFAULT 0,
      paid_at TEXT,
      notif_ids TEXT NOT NULL DEFAULT '[]'
    );

    CREATE INDEX IF NOT EXISTS idx_installments_due_date ON installments(due_date);
    CREATE INDEX IF NOT EXISTS idx_installments_loan_id ON installments(loan_id);

    CREATE TABLE IF NOT EXISTS loan (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      customer_masked TEXT NOT NULL,
      agreement_no_masked TEXT NOT NULL,
      tenor INTEGER NOT NULL,
      imported_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      remind_days_before TEXT NOT NULL DEFAULT '[1,0]',
      remind_time TEXT NOT NULL DEFAULT '09:00',
      biometric_lock INTEGER NOT NULL DEFAULT 0,
      battery_prompt_shown INTEGER NOT NULL DEFAULT 0
    );

    INSERT OR IGNORE INTO settings (id, remind_days_before, remind_time, biometric_lock, battery_prompt_shown)
    VALUES (1, '[1,0]', '09:00', 0, 0);
  `);
}
