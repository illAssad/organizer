import { getDatabase } from './db.js';

export interface Todo {
  id?: number;
  title: string;
  description?: string;
  parent_id?: number;
  category_id?: number;
  status?: 'pending' | 'in_progress' | 'completed' | 'hidden';
  priority?: number;
  due_date?: string;
  details?: string;
  created_at?: string;
  updated_at?: string;
  completed_at?: string;
  is_on_plate?: number; // 0 or 1 (boolean)
  plate_order?: number;
  plate_added_at?: string;
}

export interface Category {
  id?: number;
  name: string;
  color?: string;
  icon?: string;
  created_at?: string;
}

export interface NotificationRule {
  id?: number;
  category_id: number;
  enabled?: boolean;
  notification_type?: 'desktop' | 'popup' | 'tray';
  trigger_type?: 'due_date' | 'priority' | 'time_before_due' | 'custom';
  trigger_value?: string;
  created_at?: string;
}

// ===== TODO CRUD OPERATIONS =====

export function createTodo(todo: Todo): number {
  const db = getDatabase();

  const stmt = db.prepare(`
    INSERT INTO todos (title, description, parent_id, category_id, status, priority, due_date, details)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const result = stmt.run(
    todo.title,
    todo.description || null,
    todo.parent_id || null,
    todo.category_id || null,
    todo.status || 'pending',
    todo.priority || 0,
    todo.due_date || null,
    todo.details || null
  );

  const todoId = result.lastInsertRowid as number;

  // Maintain closure table
  maintainClosureTable(todoId, todo.parent_id);

  return todoId;
}

export function getTodoById(id: number): Todo | null {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM todos WHERE id = ?');
  const row = stmt.get(id);
  return row as Todo | null;
}

export function getAllTodos(): Todo[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM todos ORDER BY created_at DESC');
  return stmt.all() as Todo[];
}

export function getTodosByStatus(status: string): Todo[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM todos WHERE status = ? ORDER BY priority DESC, due_date ASC');
  return stmt.all(status) as Todo[];
}

export function getChildTodos(parentId: number): Todo[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM todos WHERE parent_id = ? ORDER BY created_at ASC');
  return stmt.all(parentId) as Todo[];
}

export function getRootTodos(): Todo[] {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT * FROM todos
    WHERE parent_id IS NULL AND status IN ('pending', 'in_progress')
    ORDER BY priority DESC, due_date ASC
  `);
  return stmt.all() as Todo[];
}

export function updateTodo(id: number, updates: Partial<Todo>): void {
  const db = getDatabase();

  const fields: string[] = [];
  const values: any[] = [];

  if (updates.title !== undefined) {
    fields.push('title = ?');
    values.push(updates.title);
  }
  if (updates.description !== undefined) {
    fields.push('description = ?');
    values.push(updates.description);
  }
  if (updates.category_id !== undefined) {
    fields.push('category_id = ?');
    values.push(updates.category_id);
  }
  if (updates.status !== undefined) {
    fields.push('status = ?');
    values.push(updates.status);
  }
  if (updates.priority !== undefined) {
    fields.push('priority = ?');
    values.push(updates.priority);
  }
  if (updates.due_date !== undefined) {
    fields.push('due_date = ?');
    values.push(updates.due_date);
  }
  if (updates.details !== undefined) {
    fields.push('details = ?');
    values.push(updates.details);
  }
  if (updates.completed_at !== undefined) {
    fields.push('completed_at = ?');
    values.push(updates.completed_at);
  }

  fields.push('updated_at = CURRENT_TIMESTAMP');
  values.push(id);

  const stmt = db.prepare(`UPDATE todos SET ${fields.join(', ')} WHERE id = ?`);
  stmt.run(...values);
}

export function deleteTodo(id: number): void {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM todos WHERE id = ?');
  stmt.run(id);
  // Closure table entries will be automatically deleted due to ON DELETE CASCADE
}

// ===== COMPLETION LOGIC =====

export function completeTodo(id: number): void {
  const db = getDatabase();

  // Check if task has incomplete dependencies
  if (hasIncompleteDependencies(id)) {
    throw new Error('Cannot complete task: it has incomplete dependencies');
  }

  // Mark todo as completed
  const updateStmt = db.prepare(`
    UPDATE todos
    SET status = 'completed',
        completed_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `);
  updateStmt.run(id);

  // Promote all direct children to main view by clearing their parent_id
  // and updating their status to pending
  const promoteStmt = db.prepare(`
    UPDATE todos
    SET parent_id = NULL,
        status = CASE
          WHEN status = 'hidden' THEN 'pending'
          ELSE status
        END,
        updated_at = CURRENT_TIMESTAMP
    WHERE parent_id = ?
  `);
  promoteStmt.run(id);

  // Clean up closure table entries for promoted todos
  const cleanupStmt = db.prepare(`
    DELETE FROM todo_closure
    WHERE descendant_id IN (
      SELECT id FROM todos WHERE parent_id IS NULL AND status != 'hidden'
    )
    AND ancestor_id != descendant_id
  `);
  cleanupStmt.run();
}

// ===== CLOSURE TABLE MAINTENANCE =====

function maintainClosureTable(todoId: number, parentId?: number): void {
  const db = getDatabase();

  // Insert self-reference
  const selfStmt = db.prepare('INSERT INTO todo_closure (ancestor_id, descendant_id, depth) VALUES (?, ?, 0)');
  selfStmt.run(todoId, todoId);

  if (parentId) {
    // Insert relationships to all ancestors
    const ancestorStmt = db.prepare(`
      INSERT INTO todo_closure (ancestor_id, descendant_id, depth)
      SELECT ancestor_id, ?, depth + 1
      FROM todo_closure
      WHERE descendant_id = ?
    `);
    ancestorStmt.run(todoId, parentId);
  }
}

export function getTodoTree(): any[] {
  const db = getDatabase();

  // Get all todos with their depth
  const stmt = db.prepare(`
    WITH RECURSIVE tree AS (
      SELECT
        t.*,
        0 as depth,
        t.id as root_id
      FROM todos t
      WHERE t.parent_id IS NULL AND t.status IN ('pending', 'in_progress')

      UNION ALL

      SELECT
        t.*,
        tree.depth + 1,
        tree.root_id
      FROM todos t
      INNER JOIN tree ON t.parent_id = tree.id
      WHERE t.status NOT IN ('completed')
    )
    SELECT * FROM tree ORDER BY root_id, depth, priority DESC
  `);

  const rows = stmt.all() as any[];
  return buildTree(rows);
}

function buildTree(rows: any[]): any[] {
  const map = new Map();
  const roots: any[] = [];

  // First pass: create map of all nodes
  rows.forEach(row => {
    map.set(row.id, { ...row, children: [] });
  });

  // Second pass: build tree structure
  rows.forEach(row => {
    const node = map.get(row.id);
    if (row.parent_id === null) {
      roots.push(node);
    } else {
      const parent = map.get(row.parent_id);
      if (parent) {
        parent.children.push(node);
      }
    }
  });

  return roots;
}

// ===== CATEGORY OPERATIONS =====

export function createCategory(category: Category): number {
  const db = getDatabase();
  const stmt = db.prepare('INSERT INTO categories (name, color, icon) VALUES (?, ?, ?)');
  const result = stmt.run(category.name, category.color || '#1890ff', category.icon || null);
  return result.lastInsertRowid as number;
}

export function getAllCategories(): Category[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM categories ORDER BY name');
  return stmt.all() as Category[];
}

export function updateCategory(id: number, updates: Partial<Category>): void {
  const db = getDatabase();

  const fields: string[] = [];
  const values: any[] = [];

  if (updates.name !== undefined) {
    fields.push('name = ?');
    values.push(updates.name);
  }
  if (updates.color !== undefined) {
    fields.push('color = ?');
    values.push(updates.color);
  }
  if (updates.icon !== undefined) {
    fields.push('icon = ?');
    values.push(updates.icon);
  }

  values.push(id);

  const stmt = db.prepare(`UPDATE categories SET ${fields.join(', ')} WHERE id = ?`);
  stmt.run(...values);
}

export function deleteCategory(id: number): void {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM categories WHERE id = ?');
  stmt.run(id);
}

// ===== NOTIFICATION RULES =====

export function createNotificationRule(rule: NotificationRule): number {
  const db = getDatabase();
  const stmt = db.prepare(`
    INSERT INTO notification_rules (category_id, enabled, notification_type, trigger_type, trigger_value)
    VALUES (?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    rule.category_id,
    rule.enabled !== undefined ? (rule.enabled ? 1 : 0) : 1,
    rule.notification_type || 'desktop',
    rule.trigger_type || 'due_date',
    rule.trigger_value || null
  );
  return result.lastInsertRowid as number;
}

export function getNotificationRules(): NotificationRule[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM notification_rules WHERE enabled = 1');
  return stmt.all() as NotificationRule[];
}

export function getNotificationRulesByCategory(categoryId: number): NotificationRule[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM notification_rules WHERE category_id = ?');
  return stmt.all(categoryId) as NotificationRule[];
}

// ===== SETTINGS =====

export function getSetting(key: string): string | null {
  const db = getDatabase();
  const stmt = db.prepare('SELECT value FROM settings WHERE key = ?');
  const row = stmt.get(key) as { value: string } | undefined;

  // Explicitly check if row exists and has a value
  if (row && row.value !== null && row.value !== undefined) {
    return row.value;
  }
  return null;
}

export function setSetting(key: string, value: string): void {
  const db = getDatabase();
  const stmt = db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET value = ?, updated_at = CURRENT_TIMESTAMP
  `);
  stmt.run(key, value, value);
}

export function deleteSetting(key: string): void {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM settings WHERE key = ?');
  stmt.run(key);
}

// ============================================================================
// TASK DEPENDENCIES
// ============================================================================

export interface TaskDependency {
  id?: number;
  task_id: number;
  depends_on_task_id: number;
  dependency_type?: 'blocks' | 'required_for' | 'related';
  created_at?: string;
}

/**
 * Check if adding a dependency would create a cycle
 * Uses DFS to detect cycles in the dependency graph
 */
function wouldCreateCycle(taskId: number, dependsOnTaskId: number): boolean {
  const db = getDatabase();
  const visited = new Set<number>();
  const stack: number[] = [dependsOnTaskId];

  while (stack.length > 0) {
    const current = stack.pop()!;

    if (current === taskId) {
      // Found a cycle!
      return true;
    }

    if (visited.has(current)) {
      continue;
    }
    visited.add(current);

    // Get all tasks that current depends on
    const stmt = db.prepare('SELECT depends_on_task_id FROM task_dependencies WHERE task_id = ?');
    const dependencies = stmt.all(current) as { depends_on_task_id: number }[];

    for (const dep of dependencies) {
      stack.push(dep.depends_on_task_id);
    }
  }

  return false;
}

/**
 * Add a dependency between tasks
 * Prevents cycles and self-dependencies
 */
export function addDependency(
  taskId: number,
  dependsOnTaskId: number,
  dependencyType: 'blocks' | 'required_for' | 'related' = 'blocks'
): void {
  if (taskId === dependsOnTaskId) {
    throw new Error('A task cannot depend on itself');
  }

  if (wouldCreateCycle(taskId, dependsOnTaskId)) {
    throw new Error('Adding this dependency would create a cycle');
  }

  const db = getDatabase();
  const stmt = db.prepare(`
    INSERT INTO task_dependencies (task_id, depends_on_task_id, dependency_type)
    VALUES (?, ?, ?)
  `);

  stmt.run(taskId, dependsOnTaskId, dependencyType);
}

/**
 * Remove a dependency
 */
export function removeDependency(dependencyId: number): void {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM task_dependencies WHERE id = ?');
  stmt.run(dependencyId);
}

/**
 * Remove a specific dependency relationship
 */
export function removeDependencyByTasks(taskId: number, dependsOnTaskId: number): void {
  const db = getDatabase();
  const stmt = db.prepare(`
    DELETE FROM task_dependencies
    WHERE task_id = ? AND depends_on_task_id = ?
  `);
  stmt.run(taskId, dependsOnTaskId);
}

/**
 * Get all dependencies for a task (tasks that this task depends on)
 */
export function getDependencies(taskId: number): Array<TaskDependency & { task: Todo }> {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT
      td.*,
      t.id as task_id_full,
      t.title,
      t.description,
      t.status,
      t.priority,
      t.due_date,
      t.completed_at
    FROM task_dependencies td
    INNER JOIN todos t ON td.depends_on_task_id = t.id
    WHERE td.task_id = ?
    ORDER BY td.created_at DESC
  `);

  const rows = stmt.all(taskId) as any[];
  return rows.map(row => ({
    id: row.id,
    task_id: row.task_id,
    depends_on_task_id: row.depends_on_task_id,
    dependency_type: row.dependency_type,
    created_at: row.created_at,
    task: {
      id: row.task_id_full,
      title: row.title,
      description: row.description,
      status: row.status,
      priority: row.priority,
      due_date: row.due_date,
      completed_at: row.completed_at
    }
  }));
}

/**
 * Get all tasks that depend on this task (dependents)
 */
export function getDependents(taskId: number): Array<TaskDependency & { task: Todo }> {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT
      td.*,
      t.id as task_id_full,
      t.title,
      t.description,
      t.status,
      t.priority,
      t.due_date,
      t.completed_at
    FROM task_dependencies td
    INNER JOIN todos t ON td.task_id = t.id
    WHERE td.depends_on_task_id = ?
    ORDER BY td.created_at DESC
  `);

  const rows = stmt.all(taskId) as any[];
  return rows.map(row => ({
    id: row.id,
    task_id: row.task_id,
    depends_on_task_id: row.depends_on_task_id,
    dependency_type: row.dependency_type,
    created_at: row.created_at,
    task: {
      id: row.task_id_full,
      title: row.title,
      description: row.description,
      status: row.status,
      priority: row.priority,
      due_date: row.due_date,
      completed_at: row.completed_at
    }
  }));
}

/**
 * Check if a task has any incomplete dependencies
 */
export function hasIncompleteDependencies(taskId: number): boolean {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT COUNT(*) as count
    FROM task_dependencies td
    INNER JOIN todos t ON td.depends_on_task_id = t.id
    WHERE td.task_id = ? AND t.status != 'completed'
  `);

  const result = stmt.get(taskId) as { count: number };
  return result.count > 0;
}

// ===== TODAY'S PLATE OPERATIONS =====

/**
 * Add a todo to today's plate
 */
export function addToPlate(todoId: number, order?: number): void {
  const db = getDatabase();

  // If order is not specified, add to the end
  if (order === undefined || order === null) {
    // Get the max plate_order
    const maxOrderStmt = db.prepare(`
      SELECT COALESCE(MAX(plate_order), 0) as max_order
      FROM todos
      WHERE is_on_plate = 1
    `);
    const result = maxOrderStmt.get() as { max_order: number };
    order = result.max_order + 1;
  }

  const stmt = db.prepare(`
    UPDATE todos
    SET is_on_plate = 1,
        plate_order = ?,
        plate_added_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `);

  stmt.run(order, todoId);
}

/**
 * Remove a todo from today's plate
 */
export function removeFromPlate(todoId: number): void {
  const db = getDatabase();

  const stmt = db.prepare(`
    UPDATE todos
    SET is_on_plate = 0,
        plate_order = NULL,
        plate_added_at = NULL,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `);

  stmt.run(todoId);
}

/**
 * Get all todos on today's plate
 */
export function getPlatedTodos(): Todo[] {
  const db = getDatabase();

  const stmt = db.prepare(`
    SELECT *
    FROM todos
    WHERE is_on_plate = 1 AND status != 'completed'
    ORDER BY plate_order ASC
  `);

  return stmt.all() as Todo[];
}

/**
 * Clear all todos from today's plate
 */
export function clearPlate(): void {
  const db = getDatabase();

  const stmt = db.prepare(`
    UPDATE todos
    SET is_on_plate = 0,
        plate_order = NULL,
        plate_added_at = NULL
    WHERE is_on_plate = 1
  `);

  stmt.run();
}

/**
 * Reorder a todo on the plate
 */
export function reorderPlate(todoId: number, newOrder: number): void {
  const db = getDatabase();

  // Get current order
  const currentStmt = db.prepare(`
    SELECT plate_order FROM todos WHERE id = ? AND is_on_plate = 1
  `);
  const current = currentStmt.get(todoId) as { plate_order: number } | undefined;

  if (!current) {
    throw new Error('Todo is not on the plate');
  }

  const currentOrder = current.plate_order;

  // Update orders for affected items
  if (newOrder > currentOrder) {
    // Moving down: shift items up
    const shiftStmt = db.prepare(`
      UPDATE todos
      SET plate_order = plate_order - 1
      WHERE is_on_plate = 1
        AND plate_order > ?
        AND plate_order <= ?
    `);
    shiftStmt.run(currentOrder, newOrder);
  } else if (newOrder < currentOrder) {
    // Moving up: shift items down
    const shiftStmt = db.prepare(`
      UPDATE todos
      SET plate_order = plate_order + 1
      WHERE is_on_plate = 1
        AND plate_order >= ?
        AND plate_order < ?
    `);
    shiftStmt.run(newOrder, currentOrder);
  }

  // Update the target item
  const updateStmt = db.prepare(`
    UPDATE todos
    SET plate_order = ?,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `);
  updateStmt.run(newOrder, todoId);
}

/**
 * Get count of todos on today's plate
 */
export function getPlateCount(): number {
  const db = getDatabase();

  const stmt = db.prepare(`
    SELECT COUNT(*) as count
    FROM todos
    WHERE is_on_plate = 1 AND status != 'completed'
  `);

  const result = stmt.get() as { count: number };
  return result.count;
}
