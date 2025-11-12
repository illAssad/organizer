import type { DatabaseSync } from 'node:sqlite';
import { GoogleAuthService } from './googleAuth.js';
import { GoogleCalendarClient, type CalendarEvent } from './googleCalendar.js';
import { GoogleTasksClient, type TaskItem } from './googleTasks.js';
import * as queries from '../database/queries.js';
import type { Todo } from '../database/queries.js';
import type { LoggingService } from './loggingService.js';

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
    private authService: GoogleAuthService,
    private logger: LoggingService
  ) {}

  /**
   * Start the background sync service
   */
  async start(): Promise<void> {
    this.logger.logSync(null, 'Starting sync service');

    // Check if sync is enabled
    const enabled = this.getSetting('google_sync_enabled');
    if (enabled !== 'true') {
      this.logger.logSync(null, 'Sync is disabled');
      return;
    }

    // Check if authenticated
    const isAuth = await this.authService.isAuthenticated();
    if (!isAuth) {
      this.logger.logSync(null, 'Not authenticated with Google');
      return;
    }

    // Initialize clients
    try {
      const auth = await this.authService.getAuthenticatedClient();
      this.calendarClient = new GoogleCalendarClient(auth);
      this.tasksClient = new GoogleTasksClient(auth);
      this.logger.logSync(null, 'Google API clients initialized');
    } catch (error) {
      this.logger.logError('CalendarSync', error, { action: 'initialize_clients' });
      return;
    }

    // Perform initial sync
    await this.performSync('incremental');

    // Set up periodic sync
    const intervalMinutes = parseInt(this.getSetting('google_sync_interval_minutes') || '10', 10);
    this.syncInterval = setInterval(() => {
      this.performSync('incremental').catch((error) => {
        this.logger.logError('CalendarSync', error, { action: 'periodic_sync' });
      });
    }, intervalMinutes * 60 * 1000);

    this.logger.logSync(null, 'Sync service started', { intervalMinutes });
  }

  /**
   * Stop the background sync service
   */
  stop(): void {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
      this.logger.logSync(null, 'Sync service stopped');
    }
  }

  /**
   * Sync a single todo immediately (for real-time sync on create/update)
   */
  async syncSingleTodo(todoId: number): Promise<void> {
    // Check if sync is enabled
    const enabled = this.getSetting('google_sync_enabled');
    if (enabled !== 'true') {
      return;
    }

    // Check if authenticated
    const isAuth = await this.authService.isAuthenticated();
    if (!isAuth) {
      return;
    }

    try {
      // Ensure clients are initialized
      if (!this.calendarClient || !this.tasksClient) {
        const auth = await this.authService.getAuthenticatedClient();
        this.calendarClient = new GoogleCalendarClient(auth);
        this.tasksClient = new GoogleTasksClient(auth);
      }

      // Get the todo
      const todo = queries.getTodoById(todoId);
      if (!todo) {
        this.logger.logSync(todoId, 'Todo not found, skipping sync');
        return;
      }

      // Get calendar and task list IDs
      const calendarId = this.getSetting('google_sync_calendar_id') || 'primary';
      const taskListId = this.getSetting('google_sync_tasklist_id') || await this.tasksClient.getDefaultTaskListId();

      // Check if mapping exists
      const mapping = this.getMapping(todoId);

      if (mapping) {
        // Update existing Google items
        this.logger.logSync(todoId, 'Real-time update: Syncing changes to Google');
        await this.updateGoogleItems(calendarId, taskListId, todo, mapping);
      } else {
        // Create new Google items
        this.logger.logSync(todoId, 'Real-time create: Creating new Google items');
        await this.createGoogleItems(calendarId, taskListId, todo);
      }

      this.logger.logSync(todoId, 'Real-time sync completed successfully');
    } catch (error: any) {
      this.logger.logError('CalendarSync', error, { action: 'sync_single_todo', todoId });
      // Don't throw - we don't want to block the API response
    }
  }

  /**
   * Delete Google items for a todo (for real-time sync on delete)
   */
  async deleteSingleTodo(todoId: number): Promise<void> {
    // Check if sync is enabled
    const enabled = this.getSetting('google_sync_enabled');
    if (enabled !== 'true') {
      return;
    }

    // Check if authenticated
    const isAuth = await this.authService.isAuthenticated();
    if (!isAuth) {
      return;
    }

    try {
      // Ensure clients are initialized
      if (!this.calendarClient || !this.tasksClient) {
        const auth = await this.authService.getAuthenticatedClient();
        this.calendarClient = new GoogleCalendarClient(auth);
        this.tasksClient = new GoogleTasksClient(auth);
      }

      // Get the mapping
      const mapping = this.getMapping(todoId);
      if (!mapping) {
        this.logger.logSync(todoId, 'No mapping found, nothing to delete from Google');
        return;
      }

      // Get calendar and task list IDs
      const calendarId = this.getSetting('google_sync_calendar_id') || 'primary';
      const taskListId = mapping.google_tasks_list_id;

      // Delete calendar event if exists
      if (mapping.google_calendar_event_id) {
        this.logger.logSync(todoId, `Deleting Google Calendar event ${mapping.google_calendar_event_id}`);
        await this.calendarClient.deleteEvent(calendarId, mapping.google_calendar_event_id);
      }

      // Delete task if exists
      if (mapping.google_tasks_task_id && taskListId) {
        this.logger.logSync(todoId, `Deleting Google Task ${mapping.google_tasks_task_id}`);
        await this.tasksClient.deleteTask(taskListId, mapping.google_tasks_task_id);
      }

      // Delete mapping
      this.deleteMapping(todoId);

      this.logger.logSync(todoId, 'Real-time delete completed successfully');
    } catch (error: any) {
      this.logger.logError('CalendarSync', error, { action: 'delete_single_todo', todoId });
      // Don't throw - we don't want to block the API response
    }
  }

  /**
   * Perform a sync operation
   */
  async performSync(type: 'full' | 'incremental' | 'manual'): Promise<SyncResult> {
    const startTime = new Date();
    this.logger.logSync(null, `Starting ${type} sync`);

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
      this.logSyncToDatabase(type, startTime, new Date(), result);

      this.logger.logSync(null, `${type} sync completed`, result);
    } catch (error: any) {
      this.logger.logError('CalendarSync', error, { action: 'perform_sync', type });
      result.errors.push(error.message);
      this.logSyncToDatabase(type, startTime, new Date(), result);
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
    this.logger.logSync(null, `Found ${todos.length} todos to sync`);

    for (const todo of todos) {
      try {
        // Check if mapping exists
        const mapping = this.getMapping(todo.id!);

        if (mapping) {
          this.logger.logSync(todo.id!, `Has existing mapping`, {
            event: mapping.google_calendar_event_id || 'none',
            task: mapping.google_tasks_task_id || 'none'
          });

          // Update existing event/task if todo was modified
          if (this.shouldUpdateGoogle(todo, mapping)) {
            this.logger.logSync(todo.id!, `Needs update`, {
              local_updated: todo.updated_at,
              last_synced: mapping.last_synced_at
            });
            await this.updateGoogleItems(calendarId, taskListId, todo, mapping);
            result.eventsUpdated++;
            result.tasksUpdated++;
            result.todosSynced++;
          } else {
            this.logger.logSync(todo.id!, 'Up to date, skipping');
          }
        } else {
          this.logger.logSync(todo.id!, 'No mapping, will create new Google items');
          // Create new event and task
          await this.createGoogleItems(calendarId, taskListId, todo);
          result.eventsCreated++;
          result.tasksCreated++;
          result.todosSynced++;
        }
      } catch (error: any) {
        this.logger.logError('CalendarSync', error, { action: 'sync_todo', todoId: todo.id });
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
          this.logger.logError('CalendarSync', error, { action: 'process_event', eventId: event.id });
          result.errors.push(`Event ${event.id}: ${error.message}`);
        }
      }

      // Fetch updated tasks from Google Tasks
      const tasks = await this.tasksClient!.listTasksSince(taskListId, since);

      for (const task of tasks) {
        try {
          await this.processGoogleTask(task);
        } catch (error: any) {
          this.logger.logError('CalendarSync', error, { action: 'process_task', taskId: task.id });
          result.errors.push(`Task ${task.id}: ${error.message}`);
        }
      }
    } catch (error: any) {
      this.logger.logError('CalendarSync', error, { action: 'pull_google_changes' });
      result.errors.push(error.message);
    }

    return result;
  }

  /**
   * Create Google Calendar event and/or Task for a todo based on sync type
   * Includes idempotency check and cleanup on failure
   */
  private async createGoogleItems(calendarId: string, taskListId: string, todo: Todo): Promise<void> {
    const syncType = todo.google_sync_type || 'task'; // Default to 'task'

    // CRITICAL FIX: Recheck mapping right before creation (race condition protection)
    const existingMapping = this.getMapping(todo.id!);
    if (existingMapping) {
      this.logger.logSync(todo.id!, 'Already has mapping, skipping creation (idempotency check)');
      return;
    }

    this.logger.logSync(todo.id!, `Creating Google items with sync type: ${syncType}`);

    let eventId: string | undefined;
    let taskId: string | undefined;
    let googleUpdated: string | undefined;

    // Wrap in try-catch to handle partial failures and cleanup
    try {
      // Create calendar event if needed
      if (syncType === 'event' || syncType === 'both') {
        this.logger.logSync(todo.id!, 'Creating Google Calendar event');
        const event = await this.calendarClient!.createEvent(calendarId, todo);
        eventId = event.id;
        googleUpdated = event.updated;
        this.logger.logSync(todo.id!, `Created Google Calendar event ${eventId}`);
      }

      // Create Google Task if needed
      if (syncType === 'task' || syncType === 'both') {
        this.logger.logSync(todo.id!, 'Creating Google Task');
        const task = await this.tasksClient!.createTask(taskListId, todo);
        taskId = task.id;
        this.logger.logSync(todo.id!, `Created Google Task ${taskId}`);
      }

      // Create mapping only if something was created
      if (eventId || taskId) {
        this.createMapping({
          todo_id: todo.id!,
          google_calendar_event_id: eventId,
          google_tasks_task_id: taskId,
          google_tasks_list_id: taskId ? taskListId : undefined,
          last_synced_at: new Date().toISOString(),
          local_updated_at: todo.updated_at,
          google_updated_at: googleUpdated,
          sync_enabled: true,
        });

        this.logger.logSync(todo.id!, 'Successfully created and mapped Google items', {
          event: eventId || 'none',
          task: taskId || 'none'
        });
      }
    } catch (error) {
      this.logger.logError('CalendarSync', error, { action: 'create_google_items', todoId: todo.id });

      // CRITICAL: Clean up any partially created items to prevent orphans
      if (eventId) {
        try {
          this.logger.logSync(todo.id!, `Cleaning up orphaned calendar event ${eventId}`);
          await this.calendarClient!.deleteEvent(calendarId, eventId);
          this.logger.logSync(todo.id!, `Successfully deleted orphaned event ${eventId}`);
        } catch (cleanupError) {
          this.logger.logError('CalendarSync', cleanupError, { action: 'cleanup_orphaned_event', eventId });
        }
      }

      if (taskId) {
        try {
          this.logger.logSync(todo.id!, `Cleaning up orphaned task ${taskId}`);
          await this.tasksClient!.deleteTask(taskListId, taskId);
          this.logger.logSync(todo.id!, `Successfully deleted orphaned task ${taskId}`);
        } catch (cleanupError) {
          this.logger.logError('CalendarSync', cleanupError, { action: 'cleanup_orphaned_task', taskId });
        }
      }

      // Re-throw error to be caught by sync loop
      throw error;
    }
  }

  /**
   * Update existing Google Calendar event and/or Task based on sync type
   */
  private async updateGoogleItems(
    calendarId: string,
    taskListId: string,
    todo: Todo,
    mapping: SyncMapping
  ): Promise<void> {
    const syncType = todo.google_sync_type || 'task'; // Default to 'task'

    // Update calendar event if needed and exists
    if ((syncType === 'event' || syncType === 'both') && mapping.google_calendar_event_id) {
      const event = await this.calendarClient!.updateEvent(
        calendarId,
        mapping.google_calendar_event_id,
        todo
      );
      mapping.google_updated_at = event.updated;
    }

    // Update Google Task if needed and exists
    if ((syncType === 'task' || syncType === 'both') && mapping.google_tasks_task_id && mapping.google_tasks_list_id) {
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

    this.logger.logSync(todo.id!, `Updated Google items (type: ${syncType})`);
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

        this.logger.logSync(todo.id!, 'Updated local todo from Google event');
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

        this.logger.logSync(todo.id!, 'Updated local todo from Google task');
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
      AND (google_sync_type IS NULL OR google_sync_type != 'none')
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
   * Database helper: Delete sync mapping
   */
  private deleteMapping(todoId: number): void {
    const stmt = this.db.prepare('DELETE FROM calendar_sync_mappings WHERE todo_id = ?');
    stmt.run(todoId);
  }

  /**
   * Database helper: Log sync operation to database
   */
  private logSyncToDatabase(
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

  /**
   * Clean up all Google Calendar events and Tasks created by this app
   * This deletes all synced items from Google and clears the sync mappings
   */
  async cleanupGoogleItems(): Promise<{
    success: boolean;
    eventsDeleted: number;
    tasksDeleted: number;
    errors: string[];
  }> {
    const result = {
      success: false,
      eventsDeleted: 0,
      tasksDeleted: 0,
      errors: [] as string[],
    };

    try {
      this.logger.logSync(null, 'Starting cleanup of all Google items');

      // Ensure clients are initialized
      if (!this.calendarClient || !this.tasksClient) {
        const auth = await this.authService.getAuthenticatedClient();
        this.calendarClient = new GoogleCalendarClient(auth);
        this.tasksClient = new GoogleTasksClient(auth);
      }

      // Get calendar and task list IDs
      const calendarId = this.getSetting('google_sync_calendar_id') || 'primary';

      // Get all sync mappings
      const stmt = this.db.prepare(`
        SELECT * FROM calendar_sync_mappings
        WHERE sync_enabled = 1
      `);
      const mappings = stmt.all() as SyncMapping[];

      this.logger.logSync(null, `Found ${mappings.length} sync mappings to clean up`);

      // Delete each Google Calendar event
      for (const mapping of mappings) {
        if (mapping.google_calendar_event_id) {
          try {
            await this.calendarClient.deleteEvent(calendarId, mapping.google_calendar_event_id);
            result.eventsDeleted++;
            this.logger.logSync(mapping.todo_id, `Deleted event ${mapping.google_calendar_event_id}`);
          } catch (error: any) {
            // If event doesn't exist (404), that's okay - it's already deleted
            if (error.status !== 404 && error.code !== 404) {
              this.logger.logError('CalendarSync', error, { action: 'delete_event', eventId: mapping.google_calendar_event_id });
              result.errors.push(`Event ${mapping.google_calendar_event_id}: ${error.message}`);
            } else {
              result.eventsDeleted++; // Count as deleted since it's already gone
            }
          }
        }

        if (mapping.google_tasks_task_id && mapping.google_tasks_list_id) {
          try {
            await this.tasksClient.deleteTask(mapping.google_tasks_list_id, mapping.google_tasks_task_id);
            result.tasksDeleted++;
            this.logger.logSync(mapping.todo_id, `Deleted task ${mapping.google_tasks_task_id}`);
          } catch (error: any) {
            // If task doesn't exist (404), that's okay - it's already deleted
            if (error.status !== 404 && error.code !== 404) {
              this.logger.logError('CalendarSync', error, { action: 'delete_task', taskId: mapping.google_tasks_task_id });
              result.errors.push(`Task ${mapping.google_tasks_task_id}: ${error.message}`);
            } else {
              result.tasksDeleted++; // Count as deleted since it's already gone
            }
          }
        }
      }

      // Clear all sync mappings from database
      const deleteStmt = this.db.prepare('DELETE FROM calendar_sync_mappings');
      deleteStmt.run();
      this.logger.logSync(null, 'Cleared all sync mappings from database');

      result.success = result.errors.length === 0;
      this.logger.logSync(null, 'Cleanup completed', result);
    } catch (error: any) {
      this.logger.logError('CalendarSync', error, { action: 'cleanup_google_items' });
      result.errors.push(error.message);
    }

    return result;
  }
}
