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
