import { google, tasks_v1 } from 'googleapis';
import type { Todo } from '../database/queries.js';

export interface TaskItem {
  id?: string;
  title: string;
  notes?: string;
  status?: 'needsAction' | 'completed';
  due?: string;
  updated?: string;
  completed?: string;
}

export class GoogleTasksClient {
  private tasks: tasks_v1.Tasks;

  constructor(private auth: any) {
    this.tasks = google.tasks({ version: 'v1', auth });
  }

  /**
   * Create a task from a todo
   */
  async createTask(taskListId: string, todo: Todo): Promise<TaskItem> {
    const task = this.mapTodoToTask(todo);

    const response = await this.tasks.tasks.insert({
      tasklist: taskListId,
      requestBody: task,
    });

    if (!response.data.id) {
      throw new Error('Failed to create task - no ID returned');
    }

    return response.data as TaskItem;
  }

  /**
   * Update an existing task
   */
  async updateTask(taskListId: string, taskId: string, todo: Todo): Promise<TaskItem> {
    const task = this.mapTodoToTask(todo);

    const response = await this.tasks.tasks.update({
      tasklist: taskListId,
      task: taskId,
      requestBody: task,
    });

    return response.data as TaskItem;
  }

  /**
   * Delete a task
   */
  async deleteTask(taskListId: string, taskId: string): Promise<void> {
    await this.tasks.tasks.delete({
      tasklist: taskListId,
      task: taskId,
    });
  }

  /**
   * Get a single task
   */
  async getTask(taskListId: string, taskId: string): Promise<TaskItem | null> {
    try {
      const response = await this.tasks.tasks.get({
        tasklist: taskListId,
        task: taskId,
      });

      return response.data as TaskItem;
    } catch (error: any) {
      if (error.code === 404) {
        return null;
      }
      throw error;
    }
  }

  /**
   * List tasks modified since a specific time
   */
  async listTasksSince(taskListId: string, since: Date): Promise<TaskItem[]> {
    const response = await this.tasks.tasks.list({
      tasklist: taskListId,
      updatedMin: since.toISOString(),
      showCompleted: true,
      showHidden: false,
      maxResults: 100,
    });

    return (response.data.items || []) as TaskItem[];
  }

  /**
   * List all task lists for the user
   */
  async listTaskLists(): Promise<Array<{ id: string; title: string }>> {
    const response = await this.tasks.tasklists.list();

    return (response.data.items || []).map((list) => ({
      id: list.id || '',
      title: list.title || 'Unnamed List',
    }));
  }

  /**
   * Get the default task list ID
   */
  async getDefaultTaskListId(): Promise<string> {
    const lists = await this.listTaskLists();
    // Google Tasks always has a default list called "My Tasks"
    const defaultList = lists.find((list) => list.title === 'My Tasks');
    return defaultList?.id || lists[0]?.id || '@default';
  }

  /**
   * Map a Todo to a Google Task
   */
  private mapTodoToTask(todo: Todo): tasks_v1.Schema$Task {
    const task: tasks_v1.Schema$Task = {
      title: todo.title,
    };

    // Build notes with todo details
    let notes = '';
    if (todo.description) {
      notes += `${todo.description}\n\n`;
    }
    if (todo.details) {
      notes += `${todo.details}\n\n`;
    }
    notes += `Priority: ${todo.priority || 0}\n`;
    notes += `\n[Created in Sticky Todo App]`;
    task.notes = notes;

    // Set due date
    if (todo.due_date) {
      // Google Tasks uses RFC 3339 timestamp (YYYY-MM-DDTHH:MM:SS.sssZ)
      // but only the date part is used for due dates
      const dueDate = new Date(todo.due_date);
      task.due = dueDate.toISOString();
    }

    // Set status
    if (todo.status === 'completed') {
      task.status = 'completed';
      if (todo.completed_at) {
        task.completed = new Date(todo.completed_at).toISOString();
      }
    } else {
      task.status = 'needsAction';
    }

    return task;
  }

  /**
   * Map a Google Task to Todo fields
   */
  mapTaskToTodo(task: TaskItem): Partial<Todo> {
    const todo: Partial<Todo> = {
      title: task.title || 'Untitled',
      description: task.notes,
    };

    // Parse due date
    if (task.due) {
      todo.due_date = task.due;
    }

    // Parse status
    if (task.status === 'completed') {
      todo.status = 'completed';
      if (task.completed) {
        todo.completed_at = task.completed;
      }
    } else {
      todo.status = 'pending';
    }

    return todo;
  }
}
