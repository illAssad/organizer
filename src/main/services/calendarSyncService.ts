import type { DatabaseSync } from 'node:sqlite';
import { GoogleAuthService } from './googleAuth.js';
import { GoogleCalendarClient, type CalendarEvent } from './googleCalendar.js';
import { GoogleTasksClient, type TaskItem } from './googleTasks.js';
import * as queries from '../database/queries.js';
import type { Todo } from '../database/queries.js';

export interface SyncResult {
  success: boolean;
  todosSync

ed: number;
  calendarEventsCreated: number;
  calendarEventsUpdated: number;
  tasksCreated: number;
  tasksUpdated: number;
  errors: string[];
}

export interface SyncMapping {
  id?: number;
  todo_id: number;
  google_calendar_event_id?: string;
  google_tasks_task_id?: string;
  google_tasks_list_id?: string;
  last_synced_at?: string;
  local_updated_at?: string;
  google_updated_at?: string;
  sync_enabled?: boolean;
}

export class CalendarSyncService {
  private syncInterval: NodeJS.Timeout | null = null;
  private calendarClient: GoogleCalendarClient | null = null;
  private tasksClient: GoogleTasksClient | null = null;

  constructor(
    private db: DatabaseSync,
    private authService: GoogleAuthService
  ) {}

  /**
   * Start the background sync service
   */
  async start(): Promise<void> {
    console.log('[CalendarSync] Starting sync service...');

    // Check if sync is enabled
    const enabled = this.getSetting('google_sync_enabled');
    if (enabled !== 'true') {
      console.log('[CalendarSync] Sync is disabled');
      return;
    }

    // Check if authenticated
    const isAuth = await this.authService.isAuthenticated();
    if (!isAuth) {
      console.log('[CalendarSync] Not authenticated with Google');
      return;
    }

    // Initialize clients
    try {
      const auth = await this.authService.getAuthenticatedClient();
      this.calendarClient = new GoogleCalendarClient(auth);
      this.tasksClient = new GoogleTasksClient(auth);
      console.log('[CalendarSync] Google API clients initialized');
    } catch (error) {
      console.error('[CalendarSync] Failed to initialize clients:', error);
      return;
    }

    // Perform initial sync
    await this.performSync('incremental');

    // Set up periodic sync
    const intervalMinutes = parseInt(this.getSetting('google_sync_interval_minutes') || '10', 10);
    this.syncInterval = setInterval(() => {
      this.performSync('incremental').catch((error) => {
        console.error('[CalendarSync] Periodic sync failed:', error);
      });
    }, intervalMinutes * 60 * 1000);

    console.log(`[CalendarSync] Sync service started (interval: ${intervalMinutes} minutes)`);
  }

  /**
   * Stop the background sync service
   */
  stop(): void {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
      console.log('[CalendarSync] Sync service stopped');
    }
  }

  /**
   * Perform a sync operation
   */
  async performSync(type: 'full' | 'incremental' | 'manual'): Promise<SyncResult> {
    const startTime = new Date();
    console.log(`[CalendarSync] Starting ${type} sync...`);

    const result: SyncResult = {
      success: false,
      todosSynced: 0,
      calendarEventsCreated: 0,
      calendarEventsUpdated: 0,
      tasksCreated: 0,
      tasksUpdated: 0,
      errors: [],
    };

    try {
      // Ensure clients are initialized
      if (!this.calendarClient || !this.tasksClient) {
        const auth = await this.authService.getAuthenticatedClient();
        this.calendarClient = new GoogleCalendarClient(auth);
        this.tasksClient = new GoogleTasksClient(auth);
      }

      // Get calendar and task list IDs
      const calendarId = this.getSetting('google_sync_calendar_id') || 'primary';
      const taskListId = this.getSetting('google_sync_tasklist_id') || await this.tasksClient.getDefaultTaskListId();

      // Sync local todos to Google
      const pushResult = await this.pushTodosToGoogle(calendarId, taskListId);
      result.todosSynced += pushResult.todosSynced;
      result.calendarEventsCreated += pushResult.eventsCreated;
      result.calendarEventsUpdated += pushResult.eventsUpdated;
      result.tasksCreated += pushResult.tasksCreated;
      result.tasksUpdated += pushResult.tasksUpdated;
      result.errors.push(...pushResult.errors);

      // Sync Google changes back to local
      const pullResult = await this.pullGoogleChangesToLocal(calendarId, taskListId);
      result.errors.push(...pullResult.errors);

      result.success = result.errors.length === 0;

      // Update last sync time
      this.setSetting('google_last_sync_time', new Date().toISOString());

      // Log sync to database
      this.logSync(type, startTime, new Date(), result);

      console.log(`[CalendarSync] ${type} sync completed:`, result);
    } catch (error: any) {
      console.error('[CalendarSync] Sync failed:', error);
      result.errors.push(error.message);
      this.logSync(type, startTime, new Date(), result);
    }

    return result;
  }

  /**
   * Push local todos to Google
   */
  private async pushTodosToGoogle(
    calendarId: string,
    taskListId: string
  ): Promise<{
    todosSynced: number;
    eventsCreated: number;
    eventsUpdated: number;
    tasksCreated: number;
    tasksUpdated: number;
    errors: string[];
  }> {
    const result = {
      todosSynced: 0,
      eventsCreated: 0,
      eventsUpdated: 0,
      tasksCreated: 0,
      tasksUpdated: 0,
      errors: [] as string[],
    };

    // Get all todos that should be synced
    const todos = this.getTodosToSync();

    for (const todo of todos) {
      try {
        // Check if mapping exists
        const mapping = this.getMapping(todo.id!);

        if (mapping) {
          // Update existing event/task if todo was modified
          if (this.shouldUpdateGoogle(todo, mapping)) {
            await this.updateGoogleItems(calendarId, taskListId, todo, mapping);
            result.eventsUpdated++;
            result.tasksUpdated++;
            result.todosSynced++;
          }
        } else {
          // Create new event and task
          await this.createGoogleItems(calendarId, taskListId, todo);
          result.eventsCreated++;
          result.tasksCreated++;
          result.todosSynced++;
        }
      } catch (error: any) {
        console.error(`[CalendarSync] Failed to sync todo ${todo.id}:`, error);
        result.errors.push(`Todo ${todo.id}: ${error.message}`);
      }
    }

    return result;
  }

  /**
   * Pull Google changes back to local
   */
  private async pullGoogleChangesToLocal(
    calendarId: string,
    taskListId: string
  ): Promise<{ errors: string[] }> {
    const result = { errors: [] as string[] };

    try {
      // Get last sync time
      const lastSyncTime = this.getSetting('google_last_sync_time');
      const since = lastSyncTime ? new Date(lastSyncTime) : new Date(Date.now() - 7 * 24 * 60 * 60 * 1000); // 7 days ago

      // Fetch updated events from Google Calendar
      const events = await this.calendarClient!.listEventsSince(calendarId, since);

      for (const event of events) {
        try {
          await this.processGoogleEvent(event);
        } catch (error: any) {
          console.error(`[CalendarSync] Failed to process event ${event.id}:`, error);
          result.errors.push(`Event ${event.id}: ${error.message}`);
        }
      }

      // Fetch updated tasks from Google Tasks
      const tasks = await this.tasksClient!.listTasksSince(taskListId, since);

      for (const task of tasks) {
        try {
          await this.processGoogleTask(task);
        } catch (error: any) {
          console.error(`[CalendarSync] Failed to process task ${task.id}:`, error);
          result.errors.push(`Task ${task.id}: ${error.message}`);
        }
      }
    } catch (error: any) {
      console.error('[CalendarSync] Failed to pull Google changes:', error);
      result.errors.push(error.message);
    }

    return result;
  }

  /**
   * Create Google Calendar event and Task for a todo
   */
  private async createGoogleItems(calendarId: string, taskListId: string, todo: Todo): Promise<void> {
    // Create calendar event
    const event = await this.calendarClient!.createEvent(calendarId, todo);

    // Create Google Task
    const task = await this.tasksClient!.createTask(taskListId, todo);

    // Create mapping
    this.createMapping({
      todo_id: todo.id!,
      google_calendar_event_id: event.id,
      google_tasks_task_id: task.id,
      google_tasks_list_id: taskListId,
      last_synced_at: new Date().toISOString(),
      local_updated_at: todo.updated_at,
      google_updated_at: event.updated,
      sync_enabled: true,
    });

    console.log(`[CalendarSync] Created Google items for todo ${todo.id}`);
  }

  /**
   * Update existing Google Calendar event and Task
   */
  private async updateGoogleItems(
    calendarId: string,
    taskListId: string,
    todo: Todo,
    mapping: SyncMapping
  ): Promise<void> {
    // Update calendar event
    if (mapping.google_calendar_event_id) {
      const event = await this.calendarClient!.updateEvent(
        calendarId,
        mapping.google_calendar_event_id,
        todo
      );
      mapping.google_updated_at = event.updated;
    }

    // Update Google Task
    if (mapping.google_tasks_task_id && mapping.google_tasks_list_id) {
      await this.tasksClient!.updateTask(
        mapping.google_tasks_list_id,
        mapping.google_tasks_task_id,
        todo
      );
    }

    // Update mapping
    this.updateMapping({
      ...mapping,
      last_synced_at: new Date().toISOString(),
      local_updated_at: todo.updated_at,
    });

    console.log(`[CalendarSync] Updated Google items for todo ${todo.id}`);
  }

  /**
   * Process a Google Calendar event and update local todo
   */
  private async processGoogleEvent(event: CalendarEvent): Promise<void> {
    // Find mapping by event ID
    const mapping = this.getMappingByEventId(event.id!);

    if (mapping) {
      // Update existing todo
      const todo = queries.getTodoById(mapping.todo_id);
      if (todo && this.shouldUpdateLocal(event, mapping)) {
        const updates = this.calendarClient!.mapEventToTodo(event);
        queries.updateTodo(todo.id!, updates);

        this.updateMapping({
          ...mapping,
          google_updated_at: event.updated,
          last_synced_at: new Date().toISOString(),
        });

        console.log(`[CalendarSync] Updated local todo ${todo.id} from Google event`);
      }
    }
    // Note: We don't create new todos from Google events - only sync existing ones
  }

  /**
   * Process a Google Task and update local todo
   */
  private async processGoogleTask(task: TaskItem): Promise<void> {
    // Find mapping by task ID
    const mapping = this.getMappingByTaskId(task.id!);

    if (mapping) {
      // Update existing todo
      const todo = queries.getTodoById(mapping.todo_id);
      if (todo && this.shouldUpdateLocal(task, mapping)) {
        const updates = this.tasksClient!.mapTaskToTodo(task);
        queries.updateTodo(todo.id!, updates);

        this.updateMapping({
          ...mapping,
          google_updated_at: task.updated,
          last_synced_at: new Date().toISOString(),
        });

        console.log(`[CalendarSync] Updated local todo ${todo.id} from Google task`);
      }
    }
    // Note: We don't create new todos from Google tasks - only sync existing ones
  }

  /**
   * Get todos that should be synced to Google
   */
  private getTodosToSync(): Todo[] {
    const syncCompleted = this.getSetting('google_sync_completed_tasks') === 'true';

    let query = `
      SELECT * FROM todos
      WHERE due_date IS NOT NULL
    `;

    if (!syncCompleted) {
      query += ` AND status != 'completed'`;
    }

    query += ` ORDER BY updated_at DESC`;

    const stmt = this.db.prepare(query);
    return stmt.all() as Todo[];
  }

  /**
   * Check if a todo should be updated on Google
   */
  private shouldUpdateGoogle(todo: Todo, mapping: SyncMapping): boolean {
    if (!mapping.local_updated_at || !todo.updated_at) {
      return true;
    }

    const todoUpdated = new Date(todo.updated_at);
    const lastSynced = new Date(mapping.local_updated_at);

    return todoUpdated > lastSynced;
  }

  /**
   * Check if a local todo should be updated from Google
   */
  private shouldUpdateLocal(googleItem: CalendarEvent | TaskItem, mapping: SyncMapping): boolean {
    if (!mapping.google_updated_at || !googleItem.updated) {
      return true;
    }

    const googleUpdated = new Date(googleItem.updated);
    const lastSynced = new Date(mapping.google_updated_at);

    return googleUpdated > lastSynced;
  }

  /**
   * Database helper: Get sync mapping by todo ID
   */
  private getMapping(todoId: number): SyncMapping | null {
    const stmt = this.db.prepare('SELECT * FROM calendar_sync_mappings WHERE todo_id = ?');
    return stmt.get(todoId) as SyncMapping | null;
  }

  /**
   * Database helper: Get sync mapping by event ID
   */
  private getMappingByEventId(eventId: string): SyncMapping | null {
    const stmt = this.db.prepare('SELECT * FROM calendar_sync_mappings WHERE google_calendar_event_id = ?');
    return stmt.get(eventId) as SyncMapping | null;
  }

  /**
   * Database helper: Get sync mapping by task ID
   */
  private getMappingByTaskId(taskId: string): SyncMapping | null {
    const stmt = this.db.prepare('SELECT * FROM calendar_sync_mappings WHERE google_tasks_task_id = ?');
    return stmt.get(taskId) as SyncMapping | null;
  }

  /**
   * Database helper: Create sync mapping
   */
  private createMapping(mapping: SyncMapping): void {
    const stmt = this.db.prepare(`
      INSERT INTO calendar_sync_mappings (
        todo_id, google_calendar_event_id, google_tasks_task_id, google_tasks_list_id,
        last_synced_at, local_updated_at, google_updated_at, sync_enabled
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      mapping.todo_id,
      mapping.google_calendar_event_id || null,
      mapping.google_tasks_task_id || null,
      mapping.google_tasks_list_id || null,
      mapping.last_synced_at || null,
      mapping.local_updated_at || null,
      mapping.google_updated_at || null,
      mapping.sync_enabled ? 1 : 0
    );
  }

  /**
   * Database helper: Update sync mapping
   */
  private updateMapping(mapping: SyncMapping): void {
    const stmt = this.db.prepare(`
      UPDATE calendar_sync_mappings
      SET google_calendar_event_id = ?,
          google_tasks_task_id = ?,
          google_tasks_list_id = ?,
          last_synced_at = ?,
          local_updated_at = ?,
          google_updated_at = ?,
          sync_enabled = ?
      WHERE todo_id = ?
    `);

    stmt.run(
      mapping.google_calendar_event_id || null,
      mapping.google_tasks_task_id || null,
      mapping.google_tasks_list_id || null,
      mapping.last_synced_at || null,
      mapping.local_updated_at || null,
      mapping.google_updated_at || null,
      mapping.sync_enabled ? 1 : 0,
      mapping.todo_id
    );
  }

  /**
   * Database helper: Log sync operation
   */
  private logSync(
    type: 'full' | 'incremental' | 'manual',
    startedAt: Date,
    completedAt: Date,
    result: SyncResult
  ): void {
    const stmt = this.db.prepare(`
      INSERT INTO calendar_sync_log (
        sync_type, started_at, completed_at, todos_synced,
        calendar_events_synced, tasks_synced, errors, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      type,
      startedAt.toISOString(),
      completedAt.toISOString(),
      result.todosSynced,
      result.calendarEventsCreated + result.calendarEventsUpdated,
      result.tasksCreated + result.tasksUpdated,
      result.errors.length > 0 ? result.errors.join('\n') : null,
      result.success ? 'success' : result.errors.length > 0 ? 'partial' : 'failed'
    );
  }

  /**
   * Get setting value from database
   */
  private getSetting(key: string): string {
    const stmt = this.db.prepare('SELECT value FROM settings WHERE key = ?');
    const row = stmt.get(key) as { value: string } | undefined;
    return row?.value || '';
  }

  /**
   * Set setting value in database
   */
  private setSetting(key: string, value: string): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO settings (key, value, updated_at)
      VALUES (?, ?, datetime('now'))
    `);
    stmt.run(key, value);
  }

  /**
   * Get sync status information
   */
  getSyncStatus(): {
    enabled: boolean;
    lastSync: string | null;
    nextSync: string | null;
  } {
    const enabled = this.getSetting('google_sync_enabled') === 'true';
    const lastSync = this.getSetting('google_last_sync_time');

    let nextSync: string | null = null;
    if (enabled && lastSync && this.syncInterval) {
      const intervalMinutes = parseInt(this.getSetting('google_sync_interval_minutes') || '10', 10);
      const next = new Date(new Date(lastSync).getTime() + intervalMinutes * 60 * 1000);
      nextSync = next.toISOString();
    }

    return { enabled, lastSync: lastSync || null, nextSync };
  }
}
