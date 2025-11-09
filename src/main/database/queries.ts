import { getDatabase, clearAllMetricData, clearAllTodoData } from './db.js';
import { getLoggingService } from '../services/loggingService.js';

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
  google_sync_type?: 'task' | 'event' | 'both' | 'none';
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
    INSERT INTO todos (title, description, parent_id, category_id, status, priority, due_date, details, google_sync_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const result = stmt.run(
    todo.title,
    todo.description || null,
    todo.parent_id || null,
    todo.category_id || null,
    todo.status || 'pending',
    todo.priority || 0,
    todo.due_date || null,
    todo.details || null,
    todo.google_sync_type || 'task'
  );

  const todoId = result.lastInsertRowid as number;

  // Maintain closure table
  maintainClosureTable(todoId, todo.parent_id);

  // Schedule notifications if due_date is set
  if (todo.due_date) {
    scheduleNotificationsForTodo(todoId, todo.due_date);
  }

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
  if (updates.google_sync_type !== undefined) {
    fields.push('google_sync_type = ?');
    values.push(updates.google_sync_type);
  }

  fields.push('updated_at = CURRENT_TIMESTAMP');
  values.push(id);

  const stmt = db.prepare(`UPDATE todos SET ${fields.join(', ')} WHERE id = ?`);
  stmt.run(...values);

  // Reschedule notifications if due_date changed
  if (updates.due_date !== undefined) {
    // Delete old unsent notifications
    deleteNotificationsForTodo(id);
    // Schedule new notifications if due_date is set
    if (updates.due_date) {
      scheduleNotificationsForTodo(id, updates.due_date);
    }
  }
}

export function deleteTodo(id: number): void {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM todos WHERE id = ?');
  stmt.run(id);
  // Closure table entries will be automatically deleted due to ON DELETE CASCADE
  // Scheduled notifications will also be automatically deleted due to ON DELETE CASCADE
}

export function bulkUpdateTimelineOrder(updates: Array<{ id: number; timeline_order: number | null }>): void {
  const db = getDatabase();
  const stmt = db.prepare('UPDATE todos SET timeline_order = ? WHERE id = ?');

  // Use a transaction for bulk updates
  db.exec('BEGIN TRANSACTION');

  try {
    for (const update of updates) {
      stmt.run(update.timeline_order, update.id);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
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

// ============================================================================
// GOAL HIERARCHY & LIFE PLANNING
// ============================================================================

export interface Vision {
  id?: number;
  title: string;
  description?: string;
  target_year: number;
  category?: 'career' | 'financial' | 'health' | 'relationships' | 'personal' | 'other';
  status?: 'active' | 'achieved' | 'abandoned' | 'on_hold';
  created_at?: string;
  updated_at?: string;
  achieved_at?: string;
}

export interface AnnualGoal {
  id?: number;
  vision_id?: number;
  title: string;
  description?: string;
  target_year: number;
  category?: 'career' | 'financial' | 'health' | 'relationships' | 'personal' | 'other';
  status?: 'not_started' | 'in_progress' | 'achieved' | 'abandoned' | 'on_hold';
  progress_percentage?: number;
  created_at?: string;
  updated_at?: string;
  achieved_at?: string;
}

export interface QuarterlyOKR {
  id?: number;
  annual_goal_id?: number;
  title: string;
  description?: string;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  category?: 'career' | 'financial' | 'health' | 'relationships' | 'personal' | 'other';
  status?: 'not_started' | 'in_progress' | 'achieved' | 'abandoned' | 'on_hold';
  progress_percentage?: number;
  created_at?: string;
  updated_at?: string;
  achieved_at?: string;
}

export interface KeyResult {
  id?: number;
  okr_id: number;
  title: string;
  description?: string;
  target_value?: number;
  current_value?: number;
  unit?: string;
  status?: 'not_started' | 'in_progress' | 'achieved' | 'abandoned';
  created_at?: string;
  updated_at?: string;
  achieved_at?: string;
}

export interface GoalLink {
  id?: number;
  todo_id: number;
  vision_id?: number;
  annual_goal_id?: number;
  okr_id?: number;
  key_result_id?: number;
  created_at?: string;
}

// ===== VISION OPERATIONS =====

export function createVision(vision: Vision): number {
  const db = getDatabase();
  const stmt = db.prepare(`
    INSERT INTO visions (title, description, target_year, category, status)
    VALUES (?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    vision.title,
    vision.description || null,
    vision.target_year,
    vision.category || 'other',
    vision.status || 'active'
  );
  return result.lastInsertRowid as number;
}

export function getVisionById(id: number): Vision | null {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM visions WHERE id = ?');
  return stmt.get(id) as Vision | null;
}

export function getAllVisions(): Vision[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM visions ORDER BY target_year DESC, created_at DESC');
  return stmt.all() as Vision[];
}

export function getActiveVisions(): Vision[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM visions WHERE status = ? ORDER BY target_year DESC', );
  return stmt.all('active') as Vision[];
}

export function updateVision(id: number, updates: Partial<Vision>): void {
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
  if (updates.target_year !== undefined) {
    fields.push('target_year = ?');
    values.push(updates.target_year);
  }
  if (updates.category !== undefined) {
    fields.push('category = ?');
    values.push(updates.category);
  }
  if (updates.status !== undefined) {
    fields.push('status = ?');
    values.push(updates.status);
  }
  if (updates.achieved_at !== undefined) {
    fields.push('achieved_at = ?');
    values.push(updates.achieved_at);
  }

  fields.push('updated_at = CURRENT_TIMESTAMP');
  values.push(id);

  const stmt = db.prepare(`UPDATE visions SET ${fields.join(', ')} WHERE id = ?`);
  stmt.run(...values);
}

export function deleteVision(id: number): void {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM visions WHERE id = ?');
  stmt.run(id);
}

// ===== ANNUAL GOAL OPERATIONS =====

export function createAnnualGoal(goal: AnnualGoal): number {
  const db = getDatabase();
  const stmt = db.prepare(`
    INSERT INTO annual_goals (vision_id, title, description, target_year, category, status, progress_percentage)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    goal.vision_id || null,
    goal.title,
    goal.description || null,
    goal.target_year,
    goal.category || 'other',
    goal.status || 'not_started',
    goal.progress_percentage || 0
  );
  return result.lastInsertRowid as number;
}

export function getAnnualGoalById(id: number): AnnualGoal | null {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM annual_goals WHERE id = ?');
  return stmt.get(id) as AnnualGoal | null;
}

export function getAllAnnualGoals(): AnnualGoal[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM annual_goals ORDER BY target_year DESC, created_at DESC');
  return stmt.all() as AnnualGoal[];
}

export function getAnnualGoalsByVision(visionId: number): AnnualGoal[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM annual_goals WHERE vision_id = ? ORDER BY target_year DESC');
  return stmt.all(visionId) as AnnualGoal[];
}

export function getAnnualGoalsByYear(year: number): AnnualGoal[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM annual_goals WHERE target_year = ? ORDER BY created_at DESC');
  return stmt.all(year) as AnnualGoal[];
}

export function updateAnnualGoal(id: number, updates: Partial<AnnualGoal>): void {
  const db = getDatabase();
  const fields: string[] = [];
  const values: any[] = [];

  if (updates.vision_id !== undefined) {
    fields.push('vision_id = ?');
    values.push(updates.vision_id);
  }
  if (updates.title !== undefined) {
    fields.push('title = ?');
    values.push(updates.title);
  }
  if (updates.description !== undefined) {
    fields.push('description = ?');
    values.push(updates.description);
  }
  if (updates.target_year !== undefined) {
    fields.push('target_year = ?');
    values.push(updates.target_year);
  }
  if (updates.category !== undefined) {
    fields.push('category = ?');
    values.push(updates.category);
  }
  if (updates.status !== undefined) {
    fields.push('status = ?');
    values.push(updates.status);
  }
  if (updates.progress_percentage !== undefined) {
    fields.push('progress_percentage = ?');
    values.push(updates.progress_percentage);
  }
  if (updates.achieved_at !== undefined) {
    fields.push('achieved_at = ?');
    values.push(updates.achieved_at);
  }

  fields.push('updated_at = CURRENT_TIMESTAMP');
  values.push(id);

  const stmt = db.prepare(`UPDATE annual_goals SET ${fields.join(', ')} WHERE id = ?`);
  stmt.run(...values);
}

export function deleteAnnualGoal(id: number): void {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM annual_goals WHERE id = ?');
  stmt.run(id);
}

// ===== QUARTERLY OKR OPERATIONS =====

export function createQuarterlyOKR(okr: QuarterlyOKR): number {
  const db = getDatabase();
  const stmt = db.prepare(`
    INSERT INTO quarterly_okrs (annual_goal_id, title, description, year, quarter, category, status, progress_percentage)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    okr.annual_goal_id || null,
    okr.title,
    okr.description || null,
    okr.year,
    okr.quarter,
    okr.category || 'other',
    okr.status || 'not_started',
    okr.progress_percentage || 0
  );
  return result.lastInsertRowid as number;
}

export function getQuarterlyOKRById(id: number): QuarterlyOKR | null {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM quarterly_okrs WHERE id = ?');
  return stmt.get(id) as QuarterlyOKR | null;
}

export function getAllQuarterlyOKRs(): QuarterlyOKR[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM quarterly_okrs ORDER BY year DESC, quarter DESC');
  return stmt.all() as QuarterlyOKR[];
}

export function getQuarterlyOKRsByGoal(annualGoalId: number): QuarterlyOKR[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM quarterly_okrs WHERE annual_goal_id = ? ORDER BY year DESC, quarter DESC');
  return stmt.all(annualGoalId) as QuarterlyOKR[];
}

export function getQuarterlyOKRsByPeriod(year: number, quarter: number): QuarterlyOKR[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM quarterly_okrs WHERE year = ? AND quarter = ?');
  return stmt.all(year, quarter) as QuarterlyOKR[];
}

export function updateQuarterlyOKR(id: number, updates: Partial<QuarterlyOKR>): void {
  const db = getDatabase();
  const fields: string[] = [];
  const values: any[] = [];

  if (updates.annual_goal_id !== undefined) {
    fields.push('annual_goal_id = ?');
    values.push(updates.annual_goal_id);
  }
  if (updates.title !== undefined) {
    fields.push('title = ?');
    values.push(updates.title);
  }
  if (updates.description !== undefined) {
    fields.push('description = ?');
    values.push(updates.description);
  }
  if (updates.year !== undefined) {
    fields.push('year = ?');
    values.push(updates.year);
  }
  if (updates.quarter !== undefined) {
    fields.push('quarter = ?');
    values.push(updates.quarter);
  }
  if (updates.category !== undefined) {
    fields.push('category = ?');
    values.push(updates.category);
  }
  if (updates.status !== undefined) {
    fields.push('status = ?');
    values.push(updates.status);
  }
  if (updates.progress_percentage !== undefined) {
    fields.push('progress_percentage = ?');
    values.push(updates.progress_percentage);
  }
  if (updates.achieved_at !== undefined) {
    fields.push('achieved_at = ?');
    values.push(updates.achieved_at);
  }

  fields.push('updated_at = CURRENT_TIMESTAMP');
  values.push(id);

  const stmt = db.prepare(`UPDATE quarterly_okrs SET ${fields.join(', ')} WHERE id = ?`);
  stmt.run(...values);
}

export function deleteQuarterlyOKR(id: number): void {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM quarterly_okrs WHERE id = ?');
  stmt.run(id);
}

// ===== KEY RESULT OPERATIONS =====

export function createKeyResult(keyResult: KeyResult): number {
  const db = getDatabase();
  const stmt = db.prepare(`
    INSERT INTO key_results (okr_id, title, description, target_value, current_value, unit, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    keyResult.okr_id,
    keyResult.title,
    keyResult.description || null,
    keyResult.target_value || null,
    keyResult.current_value || 0,
    keyResult.unit || null,
    keyResult.status || 'not_started'
  );
  return result.lastInsertRowid as number;
}

export function getKeyResultById(id: number): KeyResult | null {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM key_results WHERE id = ?');
  return stmt.get(id) as KeyResult | null;
}

export function getKeyResultsByOKR(okrId: number): KeyResult[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM key_results WHERE okr_id = ? ORDER BY created_at ASC');
  return stmt.all(okrId) as KeyResult[];
}

export function updateKeyResult(id: number, updates: Partial<KeyResult>): void {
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
  if (updates.target_value !== undefined) {
    fields.push('target_value = ?');
    values.push(updates.target_value);
  }
  if (updates.current_value !== undefined) {
    fields.push('current_value = ?');
    values.push(updates.current_value);
  }
  if (updates.unit !== undefined) {
    fields.push('unit = ?');
    values.push(updates.unit);
  }
  if (updates.status !== undefined) {
    fields.push('status = ?');
    values.push(updates.status);
  }
  if (updates.achieved_at !== undefined) {
    fields.push('achieved_at = ?');
    values.push(updates.achieved_at);
  }

  fields.push('updated_at = CURRENT_TIMESTAMP');
  values.push(id);

  const stmt = db.prepare(`UPDATE key_results SET ${fields.join(', ')} WHERE id = ?`);
  stmt.run(...values);
}

export function deleteKeyResult(id: number): void {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM key_results WHERE id = ?');
  stmt.run(id);
}

// ===== GOAL LINK OPERATIONS =====

export function createGoalLink(link: GoalLink): number {
  const db = getDatabase();
  const stmt = db.prepare(`
    INSERT INTO goal_links (todo_id, vision_id, annual_goal_id, okr_id, key_result_id)
    VALUES (?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    link.todo_id,
    link.vision_id || null,
    link.annual_goal_id || null,
    link.okr_id || null,
    link.key_result_id || null
  );
  return result.lastInsertRowid as number;
}

export function getGoalLinksByTodo(todoId: number): GoalLink[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM goal_links WHERE todo_id = ?');
  return stmt.all(todoId) as GoalLink[];
}

export function getTodosByVision(visionId: number): Todo[] {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT t.* FROM todos t
    INNER JOIN goal_links gl ON t.id = gl.todo_id
    WHERE gl.vision_id = ?
    ORDER BY t.created_at DESC
  `);
  return stmt.all(visionId) as Todo[];
}

export function getTodosByAnnualGoal(annualGoalId: number): Todo[] {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT t.* FROM todos t
    INNER JOIN goal_links gl ON t.id = gl.todo_id
    WHERE gl.annual_goal_id = ?
    ORDER BY t.created_at DESC
  `);
  return stmt.all(annualGoalId) as Todo[];
}

export function getTodosByOKR(okrId: number): Todo[] {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT t.* FROM todos t
    INNER JOIN goal_links gl ON t.id = gl.todo_id
    WHERE gl.okr_id = ?
    ORDER BY t.created_at DESC
  `);
  return stmt.all(okrId) as Todo[];
}

export function deleteGoalLink(id: number): void {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM goal_links WHERE id = ?');
  stmt.run(id);
}

// ============================================================================
// METRICS TRACKING
// ============================================================================

export interface Metric {
  id?: number;
  name: string;
  description?: string;
  category?: 'health' | 'financial' | 'productivity' | 'habit' | 'custom';
  unit?: string;
  metric_type?: 'number' | 'currency' | 'duration' | 'percentage' | 'boolean';
  target_value?: number;
  target_direction?: 'increase' | 'decrease' | 'maintain';
  color?: string;
  icon?: string;
  is_active?: number;
  display_order?: number;
  created_at?: string;
  updated_at?: string;
}

export interface MetricDataPoint {
  id?: number;
  metric_id: number;
  value: number;
  recorded_at?: string;
  notes?: string;
  created_at?: string;
}

export interface MetricGoal {
  id?: number;
  metric_id: number;
  target_value: number;
  target_date: string;
  description?: string;
  status?: 'active' | 'achieved' | 'missed' | 'abandoned';
  created_at?: string;
  updated_at?: string;
  achieved_at?: string;
}

// ===== METRIC OPERATIONS =====

export function createMetric(metric: Metric): number {
  const db = getDatabase();
  const stmt = db.prepare(`
    INSERT INTO metrics (name, description, category, unit, metric_type, target_value, target_direction, color, icon, is_active, display_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    metric.name,
    metric.description || null,
    metric.category || 'custom',
    metric.unit || null,
    metric.metric_type || 'number',
    metric.target_value || null,
    metric.target_direction || 'increase',
    metric.color || '#1890ff',
    metric.icon || null,
    metric.is_active !== undefined ? metric.is_active : 1,
    metric.display_order || 0
  );
  return result.lastInsertRowid as number;
}

export function getMetricById(id: number): Metric | null {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM metrics WHERE id = ?');
  return stmt.get(id) as Metric | null;
}

export function getAllMetrics(): Metric[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM metrics ORDER BY display_order ASC, created_at DESC');
  return stmt.all() as Metric[];
}

export function getActiveMetrics(): Metric[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM metrics WHERE is_active = 1 ORDER BY display_order ASC');
  return stmt.all() as Metric[];
}

export function getMetricsByCategory(category: string): Metric[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM metrics WHERE category = ? AND is_active = 1 ORDER BY display_order ASC');
  return stmt.all(category) as Metric[];
}

export function updateMetric(id: number, updates: Partial<Metric>): void {
  const db = getDatabase();
  const fields: string[] = [];
  const values: any[] = [];

  if (updates.name !== undefined) {
    fields.push('name = ?');
    values.push(updates.name);
  }
  if (updates.description !== undefined) {
    fields.push('description = ?');
    values.push(updates.description);
  }
  if (updates.category !== undefined) {
    fields.push('category = ?');
    values.push(updates.category);
  }
  if (updates.unit !== undefined) {
    fields.push('unit = ?');
    values.push(updates.unit);
  }
  if (updates.metric_type !== undefined) {
    fields.push('metric_type = ?');
    values.push(updates.metric_type);
  }
  if (updates.target_value !== undefined) {
    fields.push('target_value = ?');
    values.push(updates.target_value);
  }
  if (updates.target_direction !== undefined) {
    fields.push('target_direction = ?');
    values.push(updates.target_direction);
  }
  if (updates.color !== undefined) {
    fields.push('color = ?');
    values.push(updates.color);
  }
  if (updates.icon !== undefined) {
    fields.push('icon = ?');
    values.push(updates.icon);
  }
  if (updates.is_active !== undefined) {
    fields.push('is_active = ?');
    values.push(updates.is_active);
  }
  if (updates.display_order !== undefined) {
    fields.push('display_order = ?');
    values.push(updates.display_order);
  }

  fields.push('updated_at = CURRENT_TIMESTAMP');
  values.push(id);

  const stmt = db.prepare(`UPDATE metrics SET ${fields.join(', ')} WHERE id = ?`);
  stmt.run(...values);
}

export function deleteMetric(id: number): void {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM metrics WHERE id = ?');
  stmt.run(id);
}

// ===== METRIC DATA POINT OPERATIONS =====

export function createMetricDataPoint(dataPoint: MetricDataPoint): number {
  const db = getDatabase();
  const stmt = db.prepare(`
    INSERT INTO metric_data_points (metric_id, value, recorded_at, notes)
    VALUES (?, ?, ?, ?)
  `);
  const result = stmt.run(
    dataPoint.metric_id,
    dataPoint.value,
    dataPoint.recorded_at || new Date().toISOString(),
    dataPoint.notes || null
  );
  return result.lastInsertRowid as number;
}

export function getMetricDataPoints(metricId: number, limit?: number): MetricDataPoint[] {
  const db = getDatabase();
  const sql = limit
    ? 'SELECT * FROM metric_data_points WHERE metric_id = ? ORDER BY recorded_at DESC LIMIT ?'
    : 'SELECT * FROM metric_data_points WHERE metric_id = ? ORDER BY recorded_at DESC';

  const stmt = db.prepare(sql);
  return limit ? (stmt.all(metricId, limit) as MetricDataPoint[]) : (stmt.all(metricId) as MetricDataPoint[]);
}

export function getMetricDataPointsByDateRange(
  metricId: number,
  startDate: string,
  endDate: string
): MetricDataPoint[] {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT * FROM metric_data_points
    WHERE metric_id = ? AND recorded_at >= ? AND recorded_at <= ?
    ORDER BY recorded_at ASC
  `);
  return stmt.all(metricId, startDate, endDate) as MetricDataPoint[];
}

export function getLatestMetricValue(metricId: number): MetricDataPoint | null {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT * FROM metric_data_points
    WHERE metric_id = ?
    ORDER BY recorded_at DESC
    LIMIT 1
  `);
  return stmt.get(metricId) as MetricDataPoint | null;
}

export function updateMetricDataPoint(id: number, updates: Partial<MetricDataPoint>): void {
  const db = getDatabase();
  const fields: string[] = [];
  const values: any[] = [];

  if (updates.value !== undefined) {
    fields.push('value = ?');
    values.push(updates.value);
  }
  if (updates.recorded_at !== undefined) {
    fields.push('recorded_at = ?');
    values.push(updates.recorded_at);
  }
  if (updates.notes !== undefined) {
    fields.push('notes = ?');
    values.push(updates.notes);
  }

  if (fields.length === 0) {
    throw new Error('No fields to update');
  }

  values.push(id);

  const stmt = db.prepare(`UPDATE metric_data_points SET ${fields.join(', ')} WHERE id = ?`);
  stmt.run(...values);
}

export function deleteMetricDataPoint(id: number): void {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM metric_data_points WHERE id = ?');
  stmt.run(id);
}

// ===== METRIC GOAL OPERATIONS =====

export function createMetricGoal(goal: MetricGoal): number {
  const db = getDatabase();
  const stmt = db.prepare(`
    INSERT INTO metric_goals (metric_id, target_value, target_date, description, status)
    VALUES (?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    goal.metric_id,
    goal.target_value,
    goal.target_date,
    goal.description || null,
    goal.status || 'active'
  );
  return result.lastInsertRowid as number;
}

export function getMetricGoalsByMetric(metricId: number): MetricGoal[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM metric_goals WHERE metric_id = ? ORDER BY target_date ASC');
  return stmt.all(metricId) as MetricGoal[];
}

export function getActiveMetricGoals(): MetricGoal[] {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM metric_goals WHERE status = ? ORDER BY target_date ASC');
  return stmt.all('active') as MetricGoal[];
}

export function updateMetricGoal(id: number, updates: Partial<MetricGoal>): void {
  const db = getDatabase();
  const fields: string[] = [];
  const values: any[] = [];

  if (updates.target_value !== undefined) {
    fields.push('target_value = ?');
    values.push(updates.target_value);
  }
  if (updates.target_date !== undefined) {
    fields.push('target_date = ?');
    values.push(updates.target_date);
  }
  if (updates.description !== undefined) {
    fields.push('description = ?');
    values.push(updates.description);
  }
  if (updates.status !== undefined) {
    fields.push('status = ?');
    values.push(updates.status);
  }
  if (updates.achieved_at !== undefined) {
    fields.push('achieved_at = ?');
    values.push(updates.achieved_at);
  }

  fields.push('updated_at = CURRENT_TIMESTAMP');
  values.push(id);

  const stmt = db.prepare(`UPDATE metric_goals SET ${fields.join(', ')} WHERE id = ?`);
  stmt.run(...values);
}

export function deleteMetricGoal(id: number): void {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM metric_goals WHERE id = ?');
  stmt.run(id);
}


// ===== DATA MANAGEMENT =====

export function clearMetricData(): void {
  const db = getDatabase();
  clearAllMetricData(db);
}

export function clearTodoData(): void {
  const db = getDatabase();
  clearAllTodoData(db);
}


// ===== SCHEDULED NOTIFICATIONS QUEUE =====

export interface ScheduledNotification {
  id: number;
  todo_id: number;
  notification_type: '24h' | '1h';
  scheduled_time: string;
  sent_at: string | null;
  created_at: string;
  // Joined from todos table
  todo_title?: string;
  todo_description?: string;
  todo_due_date?: string;
}

/**
 * Schedule notifications for a todo based on its due_date
 * Creates up to 2 notifications: 24h and 1h before due
 */
export function scheduleNotificationsForTodo(todoId: number, dueDate: string): void {
  const db = getDatabase();
  const logger = getLoggingService();

  // CRITICAL FIX: Delete ALL existing notifications first (both sent and unsent)
  // This prevents duplicate notifications when updating due dates
  const deleteStmt = db.prepare('DELETE FROM scheduled_notifications WHERE todo_id = ?');
  const deleteResult = deleteStmt.run(todoId);
  logger.logNotification(todoId, `Deleted ${deleteResult.changes} existing notifications`);

  const dueDateMs = new Date(dueDate).getTime();
  const now = Date.now();

  // Calculate notification times
  const oneHourBefore = new Date(dueDateMs - (60 * 60 * 1000)).toISOString();
  const twentyFourHoursBefore = new Date(dueDateMs - (24 * 60 * 60 * 1000)).toISOString();

  // Use INSERT OR REPLACE to handle unique constraint gracefully
  const stmt = db.prepare(`
    INSERT OR REPLACE INTO scheduled_notifications (todo_id, notification_type, scheduled_time, created_at)
    VALUES (?, ?, ?, CURRENT_TIMESTAMP)
  `);

  let scheduledCount = 0;

  // Schedule 24h notification if it's in the future
  if (new Date(twentyFourHoursBefore).getTime() > now) {
    stmt.run(todoId, '24h', twentyFourHoursBefore);
    scheduledCount++;
    logger.logNotification(todoId, `Scheduled 24h notification at ${twentyFourHoursBefore}`);
  }

  // Schedule 1h notification if it's in the future
  if (new Date(oneHourBefore).getTime() > now) {
    stmt.run(todoId, '1h', oneHourBefore);
    scheduledCount++;
    logger.logNotification(todoId, `Scheduled 1h notification at ${oneHourBefore}`);
  }

  logger.logNotification(todoId, `Total ${scheduledCount} notifications scheduled`);
}

/**
 * Delete all unsent notifications for a specific todo
 */
export function deleteNotificationsForTodo(todoId: number): void {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM scheduled_notifications WHERE todo_id = ? AND sent_at IS NULL');
  const result = stmt.run(todoId);
  console.log(`[deleteNotifications] Deleted ${result.changes} unsent notifications for todo #${todoId}`);
}

/**
 * Get all pending notifications that are due (scheduled_time <= now and not sent)
 * Used by the notification scheduler to send due notifications
 */
export function getPendingNotifications(): ScheduledNotification[] {
  const db = getDatabase();

  // Convert current time to ISO string format for comparison
  const now = new Date().toISOString();

  // Debug: Log current time
  console.log(`[getPendingNotifications] Checking for notifications due before ${now}`);

  const stmt = db.prepare(`
    SELECT
      sn.*,
      t.title as todo_title,
      t.description as todo_description,
      t.due_date as todo_due_date
    FROM scheduled_notifications sn
    JOIN todos t ON sn.todo_id = t.id
    WHERE sn.sent_at IS NULL
      AND sn.scheduled_time <= ?
      AND t.status IN ('pending', 'in_progress')
    ORDER BY sn.scheduled_time ASC
  `);

  const results = stmt.all(now) as ScheduledNotification[];

  // Debug: Log results
  if (results.length > 0) {
    console.log(`[getPendingNotifications] Found ${results.length} pending notification(s):`);
    results.forEach(n => {
      console.log(`  - ID ${n.id}: ${n.notification_type} for todo #${n.todo_id} scheduled at ${n.scheduled_time}`);
    });
  }

  return results;
}

/**
 * Mark a notification as sent
 */
export function markNotificationAsSent(notificationId: number): void {
  const db = getDatabase();
  const stmt = db.prepare(`
    UPDATE scheduled_notifications
    SET sent_at = datetime('now')
    WHERE id = ?
  `);
  stmt.run(notificationId);
}

/**
 * Process all existing todos and create notifications for those with due dates
 * This is useful for retroactively adding notifications to existing todos
 */
export function processAllTodosForNotifications(): { processed: number; scheduled: number } {
  const db = getDatabase();

  // Get all todos with due dates that are pending or in_progress
  const stmt = db.prepare(`
    SELECT id, due_date
    FROM todos
    WHERE due_date IS NOT NULL
      AND status IN ('pending', 'in_progress')
  `);

  const todos = stmt.all() as Array<{ id: number; due_date: string }>;

  let scheduledCount = 0;

  console.log(`[processAllTodosForNotifications] Processing ${todos.length} todos...`);

  for (const todo of todos) {
    // Delete any existing unsent notifications
    deleteNotificationsForTodo(todo.id);

    // Schedule new notifications
    const dueDateMs = new Date(todo.due_date).getTime();
    const now = Date.now();

    // Only schedule if due date is in the future
    if (dueDateMs > now) {
      scheduleNotificationsForTodo(todo.id, todo.due_date);
      scheduledCount++;
    }
  }

  console.log(`[processAllTodosForNotifications] Processed ${todos.length} todos, scheduled notifications for ${scheduledCount} todos`);

  return { processed: todos.length, scheduled: scheduledCount };
}

/**
 * Get upcoming (unsent) notifications for UI display
 * Includes todo details
 */
export function getUpcomingNotifications(limit: number = 50): ScheduledNotification[] {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT
      sn.*,
      t.title as todo_title,
      t.description as todo_description,
      t.due_date as todo_due_date
    FROM scheduled_notifications sn
    JOIN todos t ON sn.todo_id = t.id
    WHERE sn.sent_at IS NULL
      AND t.status IN ('pending', 'in_progress')
    ORDER BY sn.scheduled_time ASC
    LIMIT ?
  `);

  return stmt.all(limit) as ScheduledNotification[];
}

/**
 * Get notification history (sent notifications) for UI display
 * Includes todo details
 */
export function getNotificationHistory(limit: number = 100): ScheduledNotification[] {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT
      sn.*,
      t.title as todo_title,
      t.description as todo_description,
      t.due_date as todo_due_date
    FROM scheduled_notifications sn
    JOIN todos t ON sn.todo_id = t.id
    WHERE sn.sent_at IS NOT NULL
    ORDER BY sn.sent_at DESC
    LIMIT ?
  `);

  return stmt.all(limit) as ScheduledNotification[];
}
