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
  details TEXT, -- JSON field for additional details that can be filled in later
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
  trigger_value TEXT, -- JSON field for flexible criteria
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
  (3, 'Urgent', '#ff4d4f', '🔥'),
  (4, 'Long-term', '#722ed1', '🎯');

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
  target_year INTEGER NOT NULL, -- Year this vision should be achieved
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
  title TEXT NOT NULL, -- The Objective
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
  target_value REAL, -- Numeric target if applicable
  current_value REAL DEFAULT 0, -- Current progress
  unit TEXT, -- Unit of measurement (e.g., 'kg', 'USD', 'minutes')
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
  unit TEXT, -- Unit of measurement (e.g., 'kg', 'USD', 'minutes', 'count')
  metric_type TEXT CHECK(metric_type IN ('number', 'currency', 'duration', 'percentage', 'boolean')) DEFAULT 'number',
  target_value REAL, -- Optional target value
  target_direction TEXT CHECK(target_direction IN ('increase', 'decrease', 'maintain')) DEFAULT 'increase',
  color TEXT DEFAULT '#1890ff', -- Color for charts
  icon TEXT, -- Icon for display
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

-- Vision indexes
CREATE INDEX IF NOT EXISTS idx_visions_status ON visions(status);
CREATE INDEX IF NOT EXISTS idx_visions_category ON visions(category);
CREATE INDEX IF NOT EXISTS idx_visions_target_year ON visions(target_year);

-- Annual goals indexes
CREATE INDEX IF NOT EXISTS idx_annual_goals_vision ON annual_goals(vision_id);
CREATE INDEX IF NOT EXISTS idx_annual_goals_status ON annual_goals(status);
CREATE INDEX IF NOT EXISTS idx_annual_goals_year ON annual_goals(target_year);

-- OKR indexes
CREATE INDEX IF NOT EXISTS idx_okrs_annual_goal ON quarterly_okrs(annual_goal_id);
CREATE INDEX IF NOT EXISTS idx_okrs_status ON quarterly_okrs(status);
CREATE INDEX IF NOT EXISTS idx_okrs_quarter ON quarterly_okrs(year, quarter);

-- Key results indexes
CREATE INDEX IF NOT EXISTS idx_key_results_okr ON key_results(okr_id);
CREATE INDEX IF NOT EXISTS idx_key_results_status ON key_results(status);

-- Goal links indexes
CREATE INDEX IF NOT EXISTS idx_goal_links_todo ON goal_links(todo_id);
CREATE INDEX IF NOT EXISTS idx_goal_links_vision ON goal_links(vision_id);
CREATE INDEX IF NOT EXISTS idx_goal_links_annual_goal ON goal_links(annual_goal_id);
CREATE INDEX IF NOT EXISTS idx_goal_links_okr ON goal_links(okr_id);
CREATE INDEX IF NOT EXISTS idx_goal_links_key_result ON goal_links(key_result_id);

-- Metric indexes
CREATE INDEX IF NOT EXISTS idx_metrics_category ON metrics(category);
CREATE INDEX IF NOT EXISTS idx_metrics_active ON metrics(is_active);
CREATE INDEX IF NOT EXISTS idx_metrics_display_order ON metrics(display_order);

-- Metric data points indexes
CREATE INDEX IF NOT EXISTS idx_metric_data_metric ON metric_data_points(metric_id);
CREATE INDEX IF NOT EXISTS idx_metric_data_recorded ON metric_data_points(recorded_at);
CREATE INDEX IF NOT EXISTS idx_metric_data_metric_date ON metric_data_points(metric_id, recorded_at);

-- Metric goals indexes
CREATE INDEX IF NOT EXISTS idx_metric_goals_metric ON metric_goals(metric_id);
CREATE INDEX IF NOT EXISTS idx_metric_goals_status ON metric_goals(status);
CREATE INDEX IF NOT EXISTS idx_metric_goals_target_date ON metric_goals(target_date);

-- ============================================================
-- DEFAULT DATA FOR NEW TABLES
-- ============================================================

-- Insert sample metrics for health tracking
INSERT OR IGNORE INTO metrics (id, name, description, category, unit, metric_type, target_direction, color, icon) VALUES
  (1, 'Weight', 'Body weight tracking', 'health', 'kg', 'number', 'decrease', '#52c41a', '⚖️'),
  (2, 'Exercise Minutes', 'Daily exercise duration', 'health', 'minutes', 'duration', 'increase', '#1890ff', '🏃'),
  (3, 'Net Worth', 'Total assets minus liabilities', 'financial', 'USD', 'currency', 'increase', '#722ed1', '💰'),
  (4, 'Monthly Savings', 'Amount saved per month', 'financial', 'USD', 'currency', 'increase', '#13c2c2', '💵'),
  (5, 'Tasks Completed', 'Daily task completion count', 'productivity', 'count', 'number', 'increase', '#faad14', '✅');

-- Insert sample metric data points to demonstrate trends
INSERT OR IGNORE INTO metric_data_points (metric_id, value, recorded_at, notes) VALUES
  -- Weight data (showing downward trend - goal is to decrease)
  (1, 85.5, datetime('now', '-14 days'), 'Starting weight'),
  (1, 85.2, datetime('now', '-12 days'), null),
  (1, 84.8, datetime('now', '-10 days'), 'Good progress'),
  (1, 84.5, datetime('now', '-8 days'), null),
  (1, 84.3, datetime('now', '-6 days'), null),
  (1, 84.0, datetime('now', '-4 days'), 'Halfway to goal'),
  (1, 83.8, datetime('now', '-2 days'), null),
  (1, 83.5, datetime('now'), 'Current weight'),

  -- Exercise Minutes (showing upward trend - goal is to increase)
  (2, 20, datetime('now', '-14 days'), 'Starting routine'),
  (2, 25, datetime('now', '-12 days'), null),
  (2, 30, datetime('now', '-10 days'), 'Building consistency'),
  (2, 35, datetime('now', '-8 days'), null),
  (2, 40, datetime('now', '-6 days'), null),
  (2, 45, datetime('now', '-4 days'), 'Feeling stronger'),
  (2, 50, datetime('now', '-2 days'), null),
  (2, 55, datetime('now'), 'New personal record'),

  -- Net Worth (showing upward trend)
  (3, 45000, datetime('now', '-90 days'), 'Q1 2024'),
  (3, 48000, datetime('now', '-60 days'), 'Q2 2024'),
  (3, 51000, datetime('now', '-30 days'), 'Q3 2024'),
  (3, 54000, datetime('now'), 'Current net worth'),

  -- Monthly Savings (variable trend)
  (4, 800, datetime('now', '-150 days'), 'January'),
  (4, 1200, datetime('now', '-120 days'), 'February'),
  (4, 950, datetime('now', '-90 days'), 'March'),
  (4, 1100, datetime('now', '-60 days'), 'April'),
  (4, 1300, datetime('now', '-30 days'), 'May'),
  (4, 1400, datetime('now'), 'June - best month'),

  -- Tasks Completed (showing upward trend)
  (5, 8, datetime('now', '-14 days'), 'Week 1'),
  (5, 10, datetime('now', '-12 days'), null),
  (5, 12, datetime('now', '-10 days'), 'Improving'),
  (5, 14, datetime('now', '-8 days'), null),
  (5, 15, datetime('now', '-6 days'), null),
  (5, 17, datetime('now', '-4 days'), 'Great productivity'),
  (5, 18, datetime('now', '-2 days'), null),
  (5, 20, datetime('now'), 'All-time high');
