import { DatabaseSync } from 'node:sqlite';
import { app } from 'electron';
import { join } from 'path';

let db: DatabaseSync | null = null;

const SCHEMA = `
-- Main todos table (Adjacency List)
CREATE TABLE IF NOT EXISTS todos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  parent_id INTEGER,
  category_id INTEGER,
  status TEXT CHECK(status IN ('pending', 'in_progress', 'completed', 'hidden')) DEFAULT 'pending',
  priority INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME,
  due_date DATETIME,
  details TEXT,
  FOREIGN KEY (parent_id) REFERENCES todos(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id)
);

-- Closure table for efficient tree queries
CREATE TABLE IF NOT EXISTS todo_closure (
  ancestor_id INTEGER NOT NULL,
  descendant_id INTEGER NOT NULL,
  depth INTEGER NOT NULL,
  PRIMARY KEY (ancestor_id, descendant_id),
  FOREIGN KEY (ancestor_id) REFERENCES todos(id) ON DELETE CASCADE,
  FOREIGN KEY (descendant_id) REFERENCES todos(id) ON DELETE CASCADE
);

-- Task dependencies (separate from parent-child hierarchy)
-- task_id depends on depends_on_task_id
CREATE TABLE IF NOT EXISTS task_dependencies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL,
  depends_on_task_id INTEGER NOT NULL,
  dependency_type TEXT CHECK(dependency_type IN ('blocks', 'required_for', 'related')) DEFAULT 'blocks',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(task_id, depends_on_task_id),
  FOREIGN KEY (task_id) REFERENCES todos(id) ON DELETE CASCADE,
  FOREIGN KEY (depends_on_task_id) REFERENCES todos(id) ON DELETE CASCADE,
  CHECK (task_id != depends_on_task_id)
);

-- Categories with notification rules
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  color TEXT DEFAULT '#1890ff',
  icon TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Notification rules per category
CREATE TABLE IF NOT EXISTS notification_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL,
  enabled BOOLEAN DEFAULT 1,
  notification_type TEXT CHECK(notification_type IN ('desktop', 'popup', 'tray')) DEFAULT 'desktop',
  trigger_type TEXT CHECK(trigger_type IN ('due_date', 'priority', 'time_before_due', 'custom')),
  trigger_value TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
);

-- Settings table for app configuration (including Claude API key)
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_todos_parent ON todos(parent_id);
CREATE INDEX IF NOT EXISTS idx_todos_category ON todos(category_id);
CREATE INDEX IF NOT EXISTS idx_todos_status ON todos(status);
CREATE INDEX IF NOT EXISTS idx_todos_due_date ON todos(due_date);
CREATE INDEX IF NOT EXISTS idx_closure_ancestor ON todo_closure(ancestor_id);
CREATE INDEX IF NOT EXISTS idx_closure_descendant ON todo_closure(descendant_id);
CREATE INDEX IF NOT EXISTS idx_dependencies_task ON task_dependencies(task_id);
CREATE INDEX IF NOT EXISTS idx_dependencies_depends_on ON task_dependencies(depends_on_task_id);

-- Insert default categories
INSERT OR IGNORE INTO categories (id, name, color, icon) VALUES
  (1, 'Personal', '#52c41a', '👤'),
  (2, 'Work', '#1890ff', '💼'),
  (3, 'Health', '#13c2c2', '💪'),
  (4, 'Financial', '#722ed1', '💰');

-- Insert default notification rules
INSERT OR IGNORE INTO notification_rules (category_id, notification_type, trigger_type, trigger_value) VALUES
  (3, 'desktop', 'due_date', '{"minutes_before": 30}'),
  (3, 'popup', 'due_date', '{"minutes_before": 5}');
`;

const MIGRATIONS = `
-- Migration: Add Today's Plate fields
-- Check if columns exist before adding them
CREATE TABLE IF NOT EXISTS _migration_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  migration_name TEXT UNIQUE NOT NULL,
  applied_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Add plate columns if they don't exist
-- SQLite doesn't support conditional ALTER TABLE, so we'll handle this in code
`;

export function initDatabase(): DatabaseSync {
  if (db) return db;

  // Get user data path for storing the database
  const userDataPath = app.getPath('userData');
  const dbPath = join(userDataPath, 'todos.db');

  console.log(`Initializing database at: ${dbPath}`);

  // Open database
  db = new DatabaseSync(dbPath);

  // Enable foreign keys
  db.exec('PRAGMA foreign_keys = ON;');

  // Execute schema
  db.exec(SCHEMA);

  // Execute migrations
  db.exec(MIGRATIONS);

  // Apply Today's Plate migration
  applyPlatemigration(db);

  console.log('Database initialized successfully');

  return db;
}

function applyPlatemigration(db: DatabaseSync): void {
  // Check if migration already applied
  const migrationCheck = db.prepare(`
    SELECT 1 FROM _migration_log WHERE migration_name = 'add_plate_fields'
  `);

  const migrationExists = migrationCheck.get();

  if (migrationExists) {
    console.log('Today\'s Plate migration already applied');
    return;
  }

  try {
    // Check if columns already exist by trying to query them
    const checkColumns = db.prepare('PRAGMA table_info(todos)');
    const columns = checkColumns.all() as Array<{name: string}>;
    const columnNames = columns.map(c => c.name);

    // Add is_on_plate column if it doesn't exist
    if (!columnNames.includes('is_on_plate')) {
      db.exec('ALTER TABLE todos ADD COLUMN is_on_plate INTEGER DEFAULT 0');
      console.log('Added is_on_plate column');
    }

    // Add plate_order column if it doesn't exist
    if (!columnNames.includes('plate_order')) {
      db.exec('ALTER TABLE todos ADD COLUMN plate_order INTEGER');
      console.log('Added plate_order column');
    }

    // Add plate_added_at column if it doesn't exist
    if (!columnNames.includes('plate_added_at')) {
      db.exec('ALTER TABLE todos ADD COLUMN plate_added_at DATETIME');
      console.log('Added plate_added_at column');
    }

    // Create index for plate queries
    db.exec('CREATE INDEX IF NOT EXISTS idx_todos_plate ON todos(is_on_plate, plate_order)');

    // Log migration as completed
    db.exec(`INSERT INTO _migration_log (migration_name) VALUES ('add_plate_fields')`);

    console.log('Today\'s Plate migration completed successfully');
  } catch (error) {
    console.error('Error applying Today\'s Plate migration:', error);
    throw error;
  }
}

export function getDatabase(): DatabaseSync {
  if (!db) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return db;
}

export function closeDatabase(): void {
  if (db) {
    db.close();
    db = null;
  }
}
