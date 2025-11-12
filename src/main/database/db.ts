import { DatabaseSync } from 'node:sqlite';
import { app } from 'electron';
import { join } from 'path';
import { getLoggingService } from '../services/loggingService.js';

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

-- ============================================================
-- GOAL HIERARCHY & LIFE PLANNING SYSTEM
-- ============================================================

-- 5-Year Visions: High-level life vision statements
CREATE TABLE IF NOT EXISTS visions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  target_year INTEGER NOT NULL,
  category TEXT CHECK(category IN ('career', 'financial', 'health', 'relationships', 'personal', 'other')) DEFAULT 'other',
  status TEXT CHECK(status IN ('active', 'achieved', 'abandoned', 'on_hold')) DEFAULT 'active',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  achieved_at DATETIME
);

-- Annual Goals: Yearly goals that support visions
CREATE TABLE IF NOT EXISTS annual_goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vision_id INTEGER,
  title TEXT NOT NULL,
  description TEXT,
  target_year INTEGER NOT NULL,
  category TEXT CHECK(category IN ('career', 'financial', 'health', 'relationships', 'personal', 'other')) DEFAULT 'other',
  status TEXT CHECK(status IN ('not_started', 'in_progress', 'achieved', 'abandoned', 'on_hold')) DEFAULT 'not_started',
  progress_percentage INTEGER DEFAULT 0 CHECK(progress_percentage >= 0 AND progress_percentage <= 100),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  achieved_at DATETIME,
  FOREIGN KEY (vision_id) REFERENCES visions(id) ON DELETE SET NULL
);

-- Quarterly OKRs: Objectives and Key Results for quarters
CREATE TABLE IF NOT EXISTS quarterly_okrs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  annual_goal_id INTEGER,
  title TEXT NOT NULL,
  description TEXT,
  year INTEGER NOT NULL,
  quarter INTEGER NOT NULL CHECK(quarter IN (1, 2, 3, 4)),
  category TEXT CHECK(category IN ('career', 'financial', 'health', 'relationships', 'personal', 'other')) DEFAULT 'other',
  status TEXT CHECK(status IN ('not_started', 'in_progress', 'achieved', 'abandoned', 'on_hold')) DEFAULT 'not_started',
  progress_percentage INTEGER DEFAULT 0 CHECK(progress_percentage >= 0 AND progress_percentage <= 100),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  achieved_at DATETIME,
  FOREIGN KEY (annual_goal_id) REFERENCES annual_goals(id) ON DELETE SET NULL
);

-- Key Results: Measurable results for OKRs
CREATE TABLE IF NOT EXISTS key_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  okr_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  target_value REAL,
  current_value REAL DEFAULT 0,
  unit TEXT,
  status TEXT CHECK(status IN ('not_started', 'in_progress', 'achieved', 'abandoned')) DEFAULT 'not_started',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  achieved_at DATETIME,
  FOREIGN KEY (okr_id) REFERENCES quarterly_okrs(id) ON DELETE CASCADE
);

-- Goal Links: Connect goals/OKRs to daily todos
CREATE TABLE IF NOT EXISTS goal_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  todo_id INTEGER NOT NULL,
  vision_id INTEGER,
  annual_goal_id INTEGER,
  okr_id INTEGER,
  key_result_id INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (todo_id) REFERENCES todos(id) ON DELETE CASCADE,
  FOREIGN KEY (vision_id) REFERENCES visions(id) ON DELETE CASCADE,
  FOREIGN KEY (annual_goal_id) REFERENCES annual_goals(id) ON DELETE CASCADE,
  FOREIGN KEY (okr_id) REFERENCES quarterly_okrs(id) ON DELETE CASCADE,
  FOREIGN KEY (key_result_id) REFERENCES key_results(id) ON DELETE CASCADE,
  CHECK (vision_id IS NOT NULL OR annual_goal_id IS NOT NULL OR okr_id IS NOT NULL OR key_result_id IS NOT NULL)
);

-- ============================================================
-- METRICS TRACKING SYSTEM
-- ============================================================

-- Metrics: Definitions of trackable metrics
CREATE TABLE IF NOT EXISTS metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT CHECK(category IN ('health', 'financial', 'productivity', 'habit', 'custom')) DEFAULT 'custom',
  unit TEXT,
  metric_type TEXT CHECK(metric_type IN ('number', 'currency', 'duration', 'percentage', 'boolean')) DEFAULT 'number',
  target_value REAL,
  target_direction TEXT CHECK(target_direction IN ('increase', 'decrease', 'maintain')) DEFAULT 'increase',
  color TEXT DEFAULT '#1890ff',
  icon TEXT,
  is_active BOOLEAN DEFAULT 1,
  display_order INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Metric Data Points: Time-series data for metrics
CREATE TABLE IF NOT EXISTS metric_data_points (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  metric_id INTEGER NOT NULL,
  value REAL NOT NULL,
  recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (metric_id) REFERENCES metrics(id) ON DELETE CASCADE
);

-- Metric Goals: Time-bound goals for metrics
CREATE TABLE IF NOT EXISTS metric_goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  metric_id INTEGER NOT NULL,
  target_value REAL NOT NULL,
  target_date DATE NOT NULL,
  description TEXT,
  status TEXT CHECK(status IN ('active', 'achieved', 'missed', 'abandoned')) DEFAULT 'active',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  achieved_at DATETIME,
  FOREIGN KEY (metric_id) REFERENCES metrics(id) ON DELETE CASCADE
);

-- ============================================================
-- INDEXES FOR NEW TABLES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_visions_status ON visions(status);
CREATE INDEX IF NOT EXISTS idx_visions_category ON visions(category);
CREATE INDEX IF NOT EXISTS idx_visions_target_year ON visions(target_year);

CREATE INDEX IF NOT EXISTS idx_annual_goals_vision ON annual_goals(vision_id);
CREATE INDEX IF NOT EXISTS idx_annual_goals_status ON annual_goals(status);
CREATE INDEX IF NOT EXISTS idx_annual_goals_year ON annual_goals(target_year);

CREATE INDEX IF NOT EXISTS idx_okrs_annual_goal ON quarterly_okrs(annual_goal_id);
CREATE INDEX IF NOT EXISTS idx_okrs_status ON quarterly_okrs(status);
CREATE INDEX IF NOT EXISTS idx_okrs_quarter ON quarterly_okrs(year, quarter);

CREATE INDEX IF NOT EXISTS idx_key_results_okr ON key_results(okr_id);
CREATE INDEX IF NOT EXISTS idx_key_results_status ON key_results(status);

CREATE INDEX IF NOT EXISTS idx_goal_links_todo ON goal_links(todo_id);
CREATE INDEX IF NOT EXISTS idx_goal_links_vision ON goal_links(vision_id);
CREATE INDEX IF NOT EXISTS idx_goal_links_annual_goal ON goal_links(annual_goal_id);
CREATE INDEX IF NOT EXISTS idx_goal_links_okr ON goal_links(okr_id);
CREATE INDEX IF NOT EXISTS idx_goal_links_key_result ON goal_links(key_result_id);

CREATE INDEX IF NOT EXISTS idx_metrics_category ON metrics(category);
CREATE INDEX IF NOT EXISTS idx_metrics_active ON metrics(is_active);
CREATE INDEX IF NOT EXISTS idx_metrics_display_order ON metrics(display_order);

CREATE INDEX IF NOT EXISTS idx_metric_data_metric ON metric_data_points(metric_id);
CREATE INDEX IF NOT EXISTS idx_metric_data_recorded ON metric_data_points(recorded_at);
CREATE INDEX IF NOT EXISTS idx_metric_data_metric_date ON metric_data_points(metric_id, recorded_at);

CREATE INDEX IF NOT EXISTS idx_metric_goals_metric ON metric_goals(metric_id);
CREATE INDEX IF NOT EXISTS idx_metric_goals_status ON metric_goals(status);
CREATE INDEX IF NOT EXISTS idx_metric_goals_target_date ON metric_goals(target_date);

-- ============================================================
-- DEFAULT DATA FOR NEW TABLES
-- ============================================================

-- Default metrics (no data points in production)
INSERT OR IGNORE INTO metrics (id, name, description, category, unit, metric_type, target_direction, color, icon) VALUES
  (1, 'Weight', 'Body weight tracking', 'health', 'kg', 'number', 'decrease', '#52c41a', '⚖️'),
  (2, 'Exercise Minutes', 'Daily exercise duration', 'health', 'minutes', 'duration', 'increase', '#1890ff', '🏃'),
  (3, 'Net Worth', 'Total assets minus liabilities', 'financial', 'USD', 'currency', 'increase', '#722ed1', '💰'),
  (4, 'Monthly Savings', 'Amount saved per month', 'financial', 'USD', 'currency', 'increase', '#13c2c2', '💵'),
  (5, 'Tasks Completed', 'Daily task completion count', 'productivity', 'count', 'number', 'increase', '#faad14', '✅');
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

export function clearAllMetricData(database: DatabaseSync): void {
  const logger = getLoggingService();
  logger.logDatabase('Clearing all metric data');
  database.exec('DELETE FROM metric_data_points;');
  database.exec('DELETE FROM metric_goals;');
  logger.logDatabase('Metric data cleared');
}

export function clearAllTodoData(database: DatabaseSync): void {
  const logger = getLoggingService();
  logger.logDatabase('Clearing all todo data');
  database.exec('DELETE FROM todos;');
  database.exec('DELETE FROM todo_closure;');
  logger.logDatabase('Todo data cleared');
}

export function initDatabase(): DatabaseSync {
  if (db) return db;

  const logger = getLoggingService();

  // Get user data path for storing the database
  const userDataPath = app.getPath('userData');
  const dbPath = join(userDataPath, 'todos.db');

  logger.logDatabase('Initializing database', { path: dbPath });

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

  // Apply Timeline Order migration
  applyTimelineOrderMigration(db);

  // Apply Cross References migration
  applyCrossReferencesMigration(db);

  // Apply Scheduled Notifications migration
  applyScheduledNotificationsMigration(db);

  // Apply Google Calendar Sync migration
  applyGoogleCalendarSyncMigration(db);

  // Apply Google Sync Type migration
  applyGoogleSyncTypeMigration(db);

  // Apply Notification Unique Constraint migration
  applyNotificationUniqueConstraintMigration(db);

  // Apply Hotkey Settings migration
  applyHotkeySettingsMigration(db);

  logger.logDatabase('Database initialized successfully');

  return db;
}

function applyPlatemigration(db: DatabaseSync): void {
  const logger = getLoggingService();

  // Check if migration already applied
  const migrationCheck = db.prepare(`
    SELECT 1 FROM _migration_log WHERE migration_name = 'add_plate_fields'
  `);

  const migrationExists = migrationCheck.get();

  if (migrationExists) {
    logger.logDatabase('Today\'s Plate migration already applied');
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
      logger.logDatabase('Added is_on_plate column');
    }

    // Add plate_order column if it doesn't exist
    if (!columnNames.includes('plate_order')) {
      db.exec('ALTER TABLE todos ADD COLUMN plate_order INTEGER');
      logger.logDatabase('Added plate_order column');
    }

    // Add plate_added_at column if it doesn't exist
    if (!columnNames.includes('plate_added_at')) {
      db.exec('ALTER TABLE todos ADD COLUMN plate_added_at DATETIME');
      logger.logDatabase('Added plate_added_at column');
    }

    // Create index for plate queries
    db.exec('CREATE INDEX IF NOT EXISTS idx_todos_plate ON todos(is_on_plate, plate_order)');

    // Log migration as completed
    db.exec(`INSERT INTO _migration_log (migration_name) VALUES ('add_plate_fields')`);

    logger.logDatabase('Today\'s Plate migration completed successfully');
  } catch (error) {
    logger.logError('Database', error, { context: 'applyPlatemigration' });
    console.error('Error applying Today\'s Plate migration:', error);
    throw error;
  }
}

function applyTimelineOrderMigration(db: DatabaseSync): void {
  const logger = getLoggingService();

  // Check if migration already applied
  const migrationCheck = db.prepare(`
    SELECT 1 FROM _migration_log WHERE migration_name = 'add_timeline_order_field'
  `);

  const migrationExists = migrationCheck.get();

  if (migrationExists) {
    logger.logDatabase('Timeline Order migration already applied');
    return;
  }

  try {
    // Check if column already exists
    const checkColumns = db.prepare('PRAGMA table_info(todos)');
    const columns = checkColumns.all() as Array<{name: string}>;
    const columnNames = columns.map(c => c.name);

    // Add timeline_order column if it doesn't exist
    if (!columnNames.includes('timeline_order')) {
      db.exec('ALTER TABLE todos ADD COLUMN timeline_order INTEGER');
      logger.logDatabase('Added timeline_order column');
    }

    // Create index for timeline queries
    db.exec('CREATE INDEX IF NOT EXISTS idx_todos_timeline_order ON todos(timeline_order)');

    // Log migration as completed
    db.exec(`INSERT INTO _migration_log (migration_name) VALUES ('add_timeline_order_field')`);

    logger.logDatabase('Timeline Order migration completed successfully');
  } catch (error) {
    logger.logError('Database', error, { context: 'applyTimelineOrderMigration' });
    console.error('Error applying Timeline Order migration:', error);
    throw error;
  }
}

function applyCrossReferencesMigration(db: DatabaseSync): void {
  const logger = getLoggingService();

  // Check if migration already applied
  const migrationCheck = db.prepare(`
    SELECT 1 FROM _migration_log WHERE migration_name = 'add_cross_references_table'
  `);

  const migrationExists = migrationCheck.get();

  if (migrationExists) {
    logger.logDatabase('Cross References migration already applied');
    return;
  }

  try {
    // Create cross_references table
    db.exec(`
      CREATE TABLE IF NOT EXISTS cross_references (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_type TEXT CHECK(source_type IN ('note', 'todo')) NOT NULL,
        source_id TEXT NOT NULL,
        target_type TEXT CHECK(target_type IN ('note', 'todo')) NOT NULL,
        target_id TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(source_type, source_id, target_type, target_id)
      )
    `);

    // Create indexes for efficient lookups
    db.exec('CREATE INDEX IF NOT EXISTS idx_cross_refs_source ON cross_references(source_type, source_id)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_cross_refs_target ON cross_references(target_type, target_id)');

    // Log migration as completed
    db.exec(`INSERT INTO _migration_log (migration_name) VALUES ('add_cross_references_table')`);

    logger.logDatabase('Cross References migration completed successfully');
  } catch (error) {
    logger.logError('Database', error, { context: 'applyCrossReferencesMigration' });
    console.error('Error applying Cross References migration:', error);
    throw error;
  }
}

function applyScheduledNotificationsMigration(db: DatabaseSync): void {
  const logger = getLoggingService();

  // Check if migration already applied
  const migrationCheck = db.prepare(`
    SELECT 1 FROM _migration_log WHERE migration_name = 'add_scheduled_notifications_table'
  `);

  const migrationExists = migrationCheck.get();

  if (migrationExists) {
    logger.logDatabase('Scheduled Notifications migration already applied');
    return;
  }

  try {
    // Create scheduled_notifications table
    db.exec(`
      CREATE TABLE IF NOT EXISTS scheduled_notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        todo_id INTEGER NOT NULL,
        notification_type TEXT CHECK(notification_type IN ('24h', '1h')) NOT NULL,
        scheduled_time TEXT NOT NULL,
        sent_at TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (todo_id) REFERENCES todos(id) ON DELETE CASCADE
      )
    `);

    // Create indexes for efficient queries
    db.exec('CREATE INDEX IF NOT EXISTS idx_scheduled_notifications_todo ON scheduled_notifications(todo_id)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_scheduled_notifications_time ON scheduled_notifications(scheduled_time, sent_at)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_scheduled_notifications_pending ON scheduled_notifications(sent_at) WHERE sent_at IS NULL');

    // Log migration as completed
    db.exec(`INSERT INTO _migration_log (migration_name) VALUES ('add_scheduled_notifications_table')`);

    logger.logDatabase('Scheduled Notifications migration completed successfully');
  } catch (error) {
    logger.logError('Database', error, { context: 'applyScheduledNotificationsMigration' });
    console.error('Error applying Scheduled Notifications migration:', error);
    throw error;
  }
}

function applyGoogleCalendarSyncMigration(db: DatabaseSync): void {
  const logger = getLoggingService();

  // Check if migration already applied
  const migrationCheck = db.prepare(`
    SELECT 1 FROM _migration_log WHERE migration_name = 'add_google_calendar_sync'
  `);

  const migrationExists = migrationCheck.get();

  if (migrationExists) {
    logger.logDatabase('Google Calendar Sync migration already applied');
    return;
  }

  try {
    logger.logDatabase('Applying Google Calendar Sync migration');

    // Check if calendar_sync_mappings table exists
    const tableCheck = db.prepare(`
      SELECT name FROM sqlite_master
      WHERE type='table' AND name='calendar_sync_mappings'
    `);

    if (!tableCheck.get()) {
      // Create calendar_sync_mappings table
      db.exec(`
        CREATE TABLE calendar_sync_mappings (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          todo_id INTEGER NOT NULL UNIQUE,
          google_calendar_event_id TEXT,
          google_tasks_task_id TEXT,
          google_tasks_list_id TEXT,
          last_synced_at DATETIME,
          local_updated_at DATETIME,
          google_updated_at DATETIME,
          sync_enabled BOOLEAN DEFAULT 1,
          FOREIGN KEY (todo_id) REFERENCES todos(id) ON DELETE CASCADE
        )
      `);
      logger.logDatabase('Created calendar_sync_mappings table');

      // Create indexes
      db.exec('CREATE INDEX IF NOT EXISTS idx_sync_mappings_todo ON calendar_sync_mappings(todo_id)');
      db.exec('CREATE INDEX IF NOT EXISTS idx_sync_mappings_event ON calendar_sync_mappings(google_calendar_event_id)');
      db.exec('CREATE INDEX IF NOT EXISTS idx_sync_mappings_task ON calendar_sync_mappings(google_tasks_task_id)');
      db.exec('CREATE INDEX IF NOT EXISTS idx_sync_mappings_enabled ON calendar_sync_mappings(sync_enabled)');
      logger.logDatabase('Created indexes for calendar_sync_mappings');
    }

    // Check if calendar_sync_log table exists
    const logTableCheck = db.prepare(`
      SELECT name FROM sqlite_master
      WHERE type='table' AND name='calendar_sync_log'
    `);

    if (!logTableCheck.get()) {
      // Create calendar_sync_log table
      db.exec(`
        CREATE TABLE calendar_sync_log (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          sync_type TEXT CHECK(sync_type IN ('full', 'incremental', 'manual')),
          started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          completed_at DATETIME,
          todos_synced INTEGER DEFAULT 0,
          calendar_events_synced INTEGER DEFAULT 0,
          tasks_synced INTEGER DEFAULT 0,
          errors TEXT,
          status TEXT CHECK(status IN ('success', 'failed', 'partial'))
        )
      `);
      logger.logDatabase('Created calendar_sync_log table');

      // Create index for sync log queries
      db.exec('CREATE INDEX IF NOT EXISTS idx_sync_log_started ON calendar_sync_log(started_at DESC)');
      logger.logDatabase('Created indexes for calendar_sync_log');
    }

    // Add Google sync settings with default values
    const settingsToAdd = [
      ['google_sync_enabled', 'false'],
      ['google_sync_calendar_id', ''],
      ['google_sync_tasklist_id', ''],
      ['google_sync_completed_tasks', 'false'],
      ['google_sync_interval_minutes', '10'],
      ['google_last_sync_time', '']
    ];

    for (const [key, value] of settingsToAdd) {
      const settingCheck = db.prepare('SELECT 1 FROM settings WHERE key = ?');
      if (!settingCheck.get(key)) {
        db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run(key, value);
        logger.logDatabase(`Added setting: ${key}`);
      }
    }

    // Log migration as completed
    db.exec(`INSERT INTO _migration_log (migration_name) VALUES ('add_google_calendar_sync')`);

    logger.logDatabase('Google Calendar Sync migration completed successfully');
  } catch (error) {
    logger.logError('Database', error, { context: 'applyGoogleCalendarSyncMigration' });
    console.error('Error applying Google Calendar Sync migration:', error);
    throw error;
  }
}

function applyGoogleSyncTypeMigration(db: DatabaseSync): void {
  const logger = getLoggingService();

  // Check if migration already applied
  const migrationCheck = db.prepare(`
    SELECT 1 FROM _migration_log WHERE migration_name = 'add_google_sync_type_field'
  `);

  const migrationExists = migrationCheck.get();

  if (migrationExists) {
    logger.logDatabase('Google Sync Type migration already applied');
    return;
  }

  try {
    // Check if column already exists
    const checkColumns = db.prepare('PRAGMA table_info(todos)');
    const columns = checkColumns.all() as Array<{name: string}>;
    const columnNames = columns.map(c => c.name);

    // Add google_sync_type column if it doesn't exist
    if (!columnNames.includes('google_sync_type')) {
      // Options: 'task', 'event', 'both', 'none'
      // Default to 'none' to prevent unwanted sync of old todos
      db.exec(`ALTER TABLE todos ADD COLUMN google_sync_type TEXT CHECK(google_sync_type IN ('task', 'event', 'both', 'none')) DEFAULT 'none'`);
      logger.logDatabase('Added google_sync_type column');

      // Update all existing todos to have 'none' as default to prevent unwanted sync
      db.exec(`UPDATE todos SET google_sync_type = 'none' WHERE google_sync_type IS NULL`);
      logger.logDatabase('Set google_sync_type = none for existing todos to prevent unwanted sync');
    }

    // Create index for sync type queries
    db.exec('CREATE INDEX IF NOT EXISTS idx_todos_google_sync_type ON todos(google_sync_type)');

    // Log migration as completed
    db.exec(`INSERT INTO _migration_log (migration_name) VALUES ('add_google_sync_type_field')`);

    logger.logDatabase('Google Sync Type migration completed successfully');
  } catch (error) {
    logger.logError('Database', error, { context: 'applyGoogleSyncTypeMigration' });
    console.error('Error applying Google Sync Type migration:', error);
    throw error;
  }
}

function applyNotificationUniqueConstraintMigration(db: DatabaseSync): void {
  const logger = getLoggingService();

  // Check if migration already applied
  const migrationCheck = db.prepare(`
    SELECT 1 FROM _migration_log WHERE migration_name = 'add_notification_unique_constraint'
  `);

  const migrationExists = migrationCheck.get();

  if (migrationExists) {
    logger.logDatabase('Notification Unique Constraint migration already applied');
    return;
  }

  try {
    logger.logDatabase('Applying Notification Unique Constraint migration');

    // SQLite doesn't support adding constraints to existing tables
    // We need to recreate the table with the constraint

    // First, create a backup of the data
    db.exec(`
      CREATE TEMP TABLE scheduled_notifications_backup AS
      SELECT DISTINCT todo_id, notification_type, scheduled_time, sent_at, created_at
      FROM scheduled_notifications;
    `);

    // Drop the old table
    db.exec('DROP TABLE scheduled_notifications;');

    // Recreate with unique constraint
    db.exec(`
      CREATE TABLE scheduled_notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        todo_id INTEGER NOT NULL,
        notification_type TEXT CHECK(notification_type IN ('24h', '1h')) NOT NULL,
        scheduled_time TEXT NOT NULL,
        sent_at TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(todo_id, notification_type),
        FOREIGN KEY (todo_id) REFERENCES todos(id) ON DELETE CASCADE
      );
    `);

    // Restore data (DISTINCT ensures no duplicates)
    db.exec(`
      INSERT OR IGNORE INTO scheduled_notifications (todo_id, notification_type, scheduled_time, sent_at, created_at)
      SELECT todo_id, notification_type, scheduled_time, sent_at, created_at
      FROM scheduled_notifications_backup;
    `);

    // Drop backup
    db.exec('DROP TABLE scheduled_notifications_backup;');

    // Recreate indexes
    db.exec('CREATE INDEX IF NOT EXISTS idx_scheduled_notifications_todo ON scheduled_notifications(todo_id)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_scheduled_notifications_time ON scheduled_notifications(scheduled_time, sent_at)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_scheduled_notifications_pending ON scheduled_notifications(sent_at) WHERE sent_at IS NULL');

    // Log migration as completed
    db.exec(`INSERT INTO _migration_log (migration_name) VALUES ('add_notification_unique_constraint')`);

    logger.logDatabase('Notification Unique Constraint migration completed successfully');
  } catch (error) {
    logger.logError('Database', error, { context: 'applyNotificationUniqueConstraintMigration' });
    console.error('Error applying Notification Unique Constraint migration:', error);
    throw error;
  }
}

function applyHotkeySettingsMigration(db: DatabaseSync): void {
  const logger = getLoggingService();

  // Check if migration already applied
  const migrationCheck = db.prepare(`
    SELECT 1 FROM _migration_log WHERE migration_name = 'add_hotkey_settings_table'
  `);

  const migrationExists = migrationCheck.get();

  if (migrationExists) {
    logger.logDatabase('Hotkey Settings migration already applied');
    return;
  }

  try {
    logger.logDatabase('Applying Hotkey Settings migration');

    // Create hotkey_settings table
    db.exec(`
      CREATE TABLE IF NOT EXISTS hotkey_settings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action TEXT NOT NULL UNIQUE,
        hotkey TEXT NOT NULL,
        description TEXT,
        enabled BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    logger.logDatabase('Created hotkey_settings table');

    // Insert default hotkeys
    const defaultHotkeys = [
      ['navigate_main', 'mod+1', 'Navigate to Main view', 1],
      ['navigate_plate', 'mod+2', 'Navigate to Today\'s Plate', 1],
      ['navigate_calendar', 'mod+3', 'Navigate to Calendar', 1],
      ['navigate_timeline', 'mod+4', 'Navigate to Timeline', 1],
      ['navigate_metrics', 'mod+5', 'Navigate to Metrics', 1],
      ['navigate_notes', 'mod+6', 'Navigate to Notes', 1],
      ['navigate_completed', 'mod+7', 'Navigate to Completed', 1],
      ['navigate_archived', 'mod+8', 'Navigate to Archived', 1],
      ['navigate_settings', 'mod+9', 'Navigate to Settings', 1],
      ['open_command_palette', 'mod+k', 'Open command palette', 1],
      ['new_todo', 'mod+n', 'Create new todo', 1],
      ['focus_search', 'mod+f', 'Focus search input', 1]
    ];

    const insertStmt = db.prepare(`
      INSERT INTO hotkey_settings (action, hotkey, description, enabled)
      VALUES (?, ?, ?, ?)
    `);

    for (const [action, hotkey, description, enabled] of defaultHotkeys) {
      insertStmt.run(action, hotkey, description, enabled);
    }

    logger.logDatabase(`Inserted ${defaultHotkeys.length} default hotkeys`);

    // Create index for faster lookups
    db.exec('CREATE INDEX IF NOT EXISTS idx_hotkey_settings_action ON hotkey_settings(action)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_hotkey_settings_enabled ON hotkey_settings(enabled)');

    // Log migration as completed
    db.exec(`INSERT INTO _migration_log (migration_name) VALUES ('add_hotkey_settings_table')`);

    logger.logDatabase('Hotkey Settings migration completed successfully');
  } catch (error) {
    logger.logError('Database', error, { context: 'applyHotkeySettingsMigration' });
    console.error('Error applying Hotkey Settings migration:', error);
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
