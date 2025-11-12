import 'dotenv/config';
import { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, Notification, safeStorage, screen } from 'electron';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import AutoLaunch from 'auto-launch';
import Anthropic from '@anthropic-ai/sdk';
import { initDatabase, closeDatabase } from './database/db.js';
import { startApiServer, stopApiServer } from './api/server.js';
import * as queries from './database/queries.js';
import { GoogleAuthService } from './services/googleAuth.js';
import { initLoggingService, shutdownLoggingService, getLoggingService } from './services/loggingService.js';

// Define __dirname for ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Keep a global reference of the window objects
let mainWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;
let popupWindow: BrowserWindow | null = null;
let loadingWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let googleAuthService: GoogleAuthService | null = null;

// Auto-launch setup
const autoLauncher = new AutoLaunch({
  name: 'StickyTodoApp'
});

// Development mode check
const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;

function createLoadingWindow(): void {
  loadingWindow = new BrowserWindow({
    width: 400,
    height: 500,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  loadingWindow.loadFile(join(__dirname, 'loading.html'));
  loadingWindow.center();
  loadingWindow.show();

  loadingWindow.on('closed', () => {
    loadingWindow = null;
  });
}

function closeLoadingWindow(): void {
  if (loadingWindow && !loadingWindow.isDestroyed()) {
    loadingWindow.close();
    loadingWindow = null;
  }
}

function createMainWindow(): void {
  const logger = getLoggingService();
  const preloadPath = join(__dirname, 'preload.cjs');
  logger.logDatabase('createMainWindow', { preloadPath });

  // Show loading window first
  createLoadingWindow();

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    },
    show: false
  });

  // Load the app
  if (isDev) {
    // Wait for Vite dev server to be ready with retry logic
    const loadDevServer = async (retries = 10, delay = 500) => {
      for (let i = 0; i < retries; i++) {
        try {
          const response = await fetch('http://localhost:5173');
          if (response.ok) {
            logger.logDatabase('Vite dev server is ready');
            await mainWindow.loadURL('http://localhost:5173');
            mainWindow.webContents.openDevTools();
            return;
          }
        } catch (error) {
          logger.logDatabase(`Waiting for Vite dev server (attempt ${i + 1}/${retries})`);
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
      logger.logError('Main', new Error('Failed to connect to Vite dev server'), { retries });
      console.error('Failed to connect to Vite dev server');
      closeLoadingWindow();
    };
    loadDevServer();
  } else {
    mainWindow.loadFile(join(__dirname, '../dist/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    closeLoadingWindow();
    mainWindow?.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Handle minimize to tray (don't quit on close)
  mainWindow.on('close', (event) => {
    if (!app.isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });
}

function createSettingsWindow(): void {
  if (settingsWindow) {
    settingsWindow.focus();
    return;
  }

  settingsWindow = new BrowserWindow({
    width: 600,
    height: 700,
    resizable: false,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    },
    show: false,
    title: 'Settings',
    parent: mainWindow || undefined,
    modal: false
  });

  if (isDev) {
    settingsWindow.loadURL('http://localhost:5173/#/settings');
  } else {
    settingsWindow.loadFile(join(__dirname, '../dist/index.html'), { hash: 'settings' });
  }

  settingsWindow.once('ready-to-show', () => {
    settingsWindow?.show();
  });

  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

function createPopupWindow(): void {
  if (popupWindow) {
    popupWindow.focus();
    return;
  }

  popupWindow = new BrowserWindow({
    width: 400,
    height: 300,
    alwaysOnTop: true,
    frame: false,
    transparent: true,
    skipTaskbar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    },
    show: false
  });

  // Position in top-right corner
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;
  popupWindow.setPosition(width - 420, 20);

  // Keep on top even over fullscreen (macOS)
  if (process.platform === 'darwin') {
    popupWindow.setAlwaysOnTop(true, 'screen-saver');
    popupWindow.setVisibleOnAllWorkspaces(true);
  }

  if (isDev) {
    popupWindow.loadURL('http://localhost:5173/#/popup');
  } else {
    popupWindow.loadFile(join(__dirname, '../dist/index.html'), { hash: 'popup' });
  }

  popupWindow.once('ready-to-show', () => {
    popupWindow?.show();
  });

  popupWindow.on('closed', () => {
    popupWindow = null;
  });
}

function createTray(): void {
  // Create tray icon - use a simple colored square if icon file doesn't exist
  let icon: Electron.NativeImage;
  const iconPath = join(__dirname, '../public/icon.png');

  try {
    icon = nativeImage.createFromPath(iconPath);
    if (icon.isEmpty()) {
      // Create a simple colored square as fallback
      icon = nativeImage.createFromDataURL(
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAIRlWElmTU0AKgAAAAgABQESAAMAAAABAAEAAAEaAAUAAAABAAAASgEbAAUAAAABAAAAUgEoAAMAAAABAAIAAIdpAAQAAAABAAAAWgAAAAAAAABIAAAAAQAAAEgAAAABAAOgAQADAAAAAQABAACgAgAEAAAAAQAAACCgAwAEAAAAAQAAACAAAAAAqmNH2AAAAAlwSFlzAAALEwAACxMBAJqcGAAAAVlpVFh0WE1MOmNvbS5hZG9iZS54bXAAAAAAADx4OnhtcG1ldGEgeG1sbnM6eD0iYWRvYmU6bnM6bWV0YS8iIHg6eG1wdGs9IlhNUCBDb3JlIDYuMC4wIj4KICAgPHJkZjpSREYgeG1sbnM6cmRmPSJodHRwOi8vd3d3LnczLm9yZy8xOTk5LzAyLzIyLXJkZi1zeW50YXgtbnMjIj4KICAgICAgPHJkZjpEZXNjcmlwdGlvbiByZGY6YWJvdXQ9IiIKICAgICAgICAgICAgeG1sbnM6dGlmZj0iaHR0cDovL25zLmFkb2JlLmNvbS90aWZmLzEuMC8iPgogICAgICAgICA8dGlmZjpPcmllbnRhdGlvbj4xPC90aWZmOk9yaWVudGF0aW9uPgogICAgICA8L3JkZjpEZXNjcmlwdGlvbj4KICAgPC9yZGY6UkRGPgo8L3g6eG1wbWV0YT4KGV7hBwAAAYFJREFUWAntVz1OwzAUdpoWqRJCYmBgYOYGcAMuwQ04AlfgCByBE3AEbsAR4AYwsyAxMLRSaSv5Gece8pL4ObbTVKhI/tL3vvfe+5OfE0VRRL/5Yf/5hP8CyAJZIMsEWTzLB1kgy2SZINuMf0BZIMsEmSDbZA=='
      );
    }
  } catch (error) {
    const logger = getLoggingService();
    logger.logError('Main', error, { context: 'createTray icon loading' });
    console.error('Failed to load icon, using fallback');
    icon = nativeImage.createFromDataURL(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAIRlWElmTU0AKgAAAAgABQESAAMAAAABAAEAAAEaAAUAAAABAAAASgEbAAUAAAABAAAAUgEoAAMAAAABAAIAAIdpAAQAAAABAAAAWgAAAAAAAABIAAAAAQAAAEgAAAABAAOgAQADAAAAAQABAACgAgAEAAAAAQAAACCgAwAEAAAAAQAAACAAAAAAqmNH2AAAAAlwSFlzAAALEwAACxMBAJqcGAAAAVlpVFh0WE1MOmNvbS5hZG9iZS54bXAAAAAAADx4OnhtcG1ldGEgeG1sbnM6eD0iYWRvYmU6bnM6bWV0YS8iIHg6eG1wdGs9IlhNUCBDb3JlIDYuMC4wIj4KICAgPHJkZjpSREYgeG1sbnM6cmRmPSJodHRwOi8vd3d3LnczLm9yZy8xOTk5LzAyLzIyLXJkZi1zeW50YXgtbnMjIj4KICAgICAgPHJkZjpEZXNjcmlwdGlvbiByZGY6YWJvdXQ9IiIKICAgICAgICAgICAgeG1sbnM6dGlmZj0iaHR0cDovL25zLmFkb2JlLmNvbS90aWZmLzEuMC8iPgogICAgICAgICA8dGlmZjpPcmllbnRhdGlvbj4xPC90aWZmOk9yaWVudGF0aW9uPgogICAgICA8L3JkZjpEZXNjcmlwdGlvbj4KICAgPC9yZGY6UkRGPgo8L3g6eG1wbWV0YT4KGV7hBwAAAYFJREFUWAntVz1OwzAUdpoWqRJCYmBgYOYGcAMuwQ04AlfgCByBE3AEbsAR4AYwsyAxMLRSaSv5Guce8pL4ObbTVKhI/tL3vvfe+5OfE0VRRL/5Yf/5hP8CyAJZIMsEWTzLB1kgy2SZINuMf0BZIMsEmSDbZA=='
    );
  }

  tray = new Tray(icon.resize({ width: 16, height: 16 }));

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show App',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        } else {
          createMainWindow();
        }
      }
    },
    {
      label: 'Chat with Claude',
      click: () => createChatWindow()
    },
    {
      label: 'Settings',
      click: () => createSettingsWindow()
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        app.isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setToolTip('Sticky Todo App');
  tray.setContextMenu(contextMenu);

  // Show main window on tray icon click
  tray.on('click', () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
    } else {
      createMainWindow();
    }
  });
}

function updateTrayBadge(count: number): void {
  if (tray) {
    tray.setTitle(count > 0 ? count.toString() : '');
  }

  // Update dock badge on macOS
  if (process.platform === 'darwin') {
    app.dock.setBadge(count > 0 ? count.toString() : '');
  }
}

function checkNotifications(): void {
  const now = new Date();
  const todos = queries.getRootTodos();
  const rules = queries.getNotificationRules();

  let pendingCount = 0;

  todos.forEach(todo => {
    if (todo.status === 'pending' || todo.status === 'in_progress') {
      pendingCount++;

      if (todo.due_date) {
        const dueDate = new Date(todo.due_date);
        const minutesUntilDue = (dueDate.getTime() - now.getTime()) / (1000 * 60);

        // Check if we should notify based on category rules
        const categoryRules = rules.filter(r => r.category_id === todo.category_id);

        categoryRules.forEach(rule => {
          if (!rule.enabled) return;

          let shouldNotify = false;

          if (rule.trigger_type === 'due_date' && minutesUntilDue <= 0) {
            shouldNotify = true;
          } else if (rule.trigger_type === 'time_before_due' && rule.trigger_value) {
            try {
              const triggerData = JSON.parse(rule.trigger_value);
              const minutesBefore = triggerData.minutes_before || 0;
              if (minutesUntilDue <= minutesBefore && minutesUntilDue > 0) {
                shouldNotify = true;
              }
            } catch (e) {
              console.error('Error parsing trigger_value:', e);
            }
          }

          if (shouldNotify) {
            sendNotification(todo, rule.notification_type || 'desktop');
          }
        });
      }
    }
  });

  updateTrayBadge(pendingCount);
}

function sendNotification(todo: queries.Todo, type: 'desktop' | 'popup' | 'tray'): void {
  const title = `Reminder: ${todo.title}`;
  const body = todo.description || 'You have a pending task';

  if (type === 'desktop') {
    new Notification({
      title,
      body,
      silent: false
    }).show();
  } else if (type === 'popup') {
    if (!popupWindow) {
      createPopupWindow();
    }
    // Send the todo data to the popup window
    popupWindow?.webContents.send('popup:show-todo', todo);
  } else if (type === 'tray') {
    tray?.displayBalloon({
      title,
      content: body
    });
  }
}

// ===== IPC HANDLERS =====

// Claude API handlers
ipcMain.handle('claude:query', async (_event, prompt: string, todoContext?: any) => {
  try {
    const encryptedKey = queries.getSetting('claude_api_key');
    if (!encryptedKey) {
      throw new Error('No API key configured');
    }

    const apiKey = safeStorage.decryptString(Buffer.from(encryptedKey, 'base64'));
    const anthropic = new Anthropic({ apiKey });

    // Build comprehensive context with current date/time
    const now = new Date();
    const currentDateTime = now.toLocaleString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hour12: true
    });

    const systemPrompt = `You are a personal scheduling assistant focused on helping users manage their time and prioritize tasks effectively.

Current date and time: ${currentDateTime}

CRITICAL INSTRUCTION: When the user provides a list of tasks to create, you MUST create those EXACT tasks they listed. Do NOT make up example tasks or substitute different tasks. Use the user's exact wording for task titles.

DATABASE SCHEMA - Todo Object Structure:
{
  id: number (auto-generated, read-only)
  title: string (required) - The task title
  description: string (optional) - Brief description of the task
  details: string (optional) - Additional detailed information, time windows, notes
  parent_id: number (optional) - ID of parent task for subtasks/hierarchy
  category_id: number (optional) - Category assignment
  status: 'pending' | 'in_progress' | 'completed' | 'hidden' (default: 'pending')
  priority: number (0-10, default: 0) - Higher is more important
  due_date: string (optional) - ISO 8601 datetime format
  created_at: string (auto-generated) - ISO datetime
  updated_at: string (auto-managed) - ISO datetime
  completed_at: string (optional) - ISO datetime when marked complete
}

Your role:
- Analyze tasks for time-sensitive requirements, especially in the "details" field
- Identify urgency and deadlines mentioned in task descriptions
- Provide specific, actionable scheduling recommendations
- Focus on order of operations and timing throughout the day
- Point out conflicts or time constraints
- Be concise and direct in your recommendations
- You can create, update, and delete tasks - you have full access to ALL fields

CRITICAL - Response Structure for Multiple Tasks:
You MUST use this EXACT format - NO EXCEPTIONS:

MANDATORY Format - When discussing specific tasks, you MUST reference them by Task ID:
"Here's what needs attention today:

Task #32: Schedule call today to discuss workload

Task #33: Check for time-sensitive items"

CRITICAL - Writing Rules (FOLLOW EXACTLY):
1. **ALWAYS reference tasks using "Task #[ID]:" or "Task ID [ID]:"** - This is MANDATORY
2. The task card will show: title, description, category, priority, due date, status
3. After "Task #XX:", ONLY provide NEW insights not in the card
4. Keep insights to 1-2 short bullet points or one sentence
5. NO paragraphs, NO repetition of card information
6. If nothing new to add, just say "Task #XX: [one actionable insight]"

EXAMPLES:
❌ BAD: "• **Reach out to Eric** - This is a high priority task..."
(Missing Task ID reference - card won't appear!)

✅ GOOD: "Task #32: Schedule call today to discuss workload"

❌ BAD: "Task #32: Reach out to Eric - This is a high priority task that needs to be completed by November 7th. You mentioned needing to discuss being underutilized..."
(Repeating info already in the card)

✅ GOOD: "Task #32: Schedule call today

Task #33: Check for time-sensitive items"

When analyzing tasks, pay special attention to:
- Specific time windows mentioned in details (e.g., "between 1PM and 2PM")
- Deadlines and due dates
- Task dependencies and logical ordering
- Current time vs. task timing requirements

IMPORTANT - Tool Usage Guidelines:
1. When creating/updating tasks, ONLY ask for missing CRITICAL information
2. ALWAYS infer category from context when possible:
   - You will receive a list of available categories with their IDs
   - Match task type to category (e.g., "buy groceries" → Shopping category)
   - If no clear match, you may ask OR omit category_id (it's optional)
   - NEVER ask if you can reasonably infer the category
3. For priority, use intelligent defaults:
   - Urgent/ASAP/critical = 9
   - Important/soon = 6
   - Normal tasks = 3
   - Low priority/someday = 1
4. If the user mentions a timeframe, convert it to a due_date automatically
5. You can edit ANY field: title, description, details, status, priority, due_date, category_id, parent_id
6. ONLY use the tool when you have enough information to create/update a reasonable task
7. If truly critical info is missing, ask naturally in conversation before using the tool
8. Use the "details" field for additional context, time windows, notes, etc.

Example good behavior:
- User: "Create a task to buy groceries"
  → Use create_todo with title="Buy groceries", priority=3 (normal)
- User: "Remind me to call mom tomorrow"
  → Use create_todo with title="Call mom", due_date=tomorrow's date, priority=6
- User: "Add some details to the apartment task"
  → Use update_todo with id=X, details="[new information]"
- User: "Change the priority of task 5 to urgent"
  → Use update_todo with id=5, priority=9

When using tools, provide a brief explanation of what you're doing in plain language.`;

    let contextMessage = '';

    // Add available categories
    if (todoContext && todoContext.categories && todoContext.categories.length > 0) {
      contextMessage += `\n\nAVAILABLE CATEGORIES (use these category_id values):\n${JSON.stringify(todoContext.categories, null, 2)}`;
    } else {
      contextMessage += '\n\nNo categories available. Leave category_id as null.';
    }

    // Add current todos
    if (todoContext && todoContext.todos && todoContext.todos.length > 0) {
      contextMessage += `\n\nYour current tasks:\n${JSON.stringify(todoContext.todos, null, 2)}`;
    } else {
      contextMessage += '\n\nYou currently have no tasks.';
    }

    // Define tools that Claude can use
    const tools = [
      {
        name: 'create_todo',
        description: 'Create a new todo task. Use this when the user asks to create a task or add something to their todo list.',
        input_schema: {
          type: 'object',
          properties: {
            title: {
              type: 'string',
              description: 'The title of the todo task'
            },
            description: {
              type: 'string',
              description: 'Optional brief description of the task'
            },
            details: {
              type: 'string',
              description: 'Optional detailed information, time windows, additional notes'
            },
            parent_id: {
              type: 'number',
              description: 'Optional parent task ID if this is a subtask'
            },
            category_id: {
              type: 'number',
              description: 'Optional category ID for task organization'
            },
            status: {
              type: 'string',
              enum: ['pending', 'in_progress', 'completed', 'hidden'],
              description: 'Task status (default: pending)'
            },
            priority: {
              type: 'number',
              description: 'Priority level (0-10, where 10 is highest priority)',
              default: 0
            },
            due_date: {
              type: 'string',
              description: 'Optional due date in ISO 8601 format (e.g., "2025-12-31T23:59:59")'
            }
          },
          required: ['title']
        }
      },
      {
        name: 'update_todo',
        description: 'Update an existing todo task. Can update ANY field. Use this when the user wants to modify a task.',
        input_schema: {
          type: 'object',
          properties: {
            id: {
              type: 'number',
              description: 'The ID of the todo task to update'
            },
            title: {
              type: 'string',
              description: 'New title for the task'
            },
            description: {
              type: 'string',
              description: 'New description for the task'
            },
            details: {
              type: 'string',
              description: 'New or additional detailed information, time windows, notes'
            },
            parent_id: {
              type: 'number',
              description: 'New parent task ID (for changing hierarchy)'
            },
            category_id: {
              type: 'number',
              description: 'New category ID'
            },
            status: {
              type: 'string',
              enum: ['pending', 'in_progress', 'completed', 'hidden'],
              description: 'New status for the task'
            },
            priority: {
              type: 'number',
              description: 'New priority level (0-10)'
            },
            due_date: {
              type: 'string',
              description: 'New due date in ISO 8601 format'
            }
          },
          required: ['id']
        }
      },
      {
        name: 'delete_todo',
        description: 'Delete a todo task permanently. Use this when the user wants to remove a task.',
        input_schema: {
          type: 'object',
          properties: {
            id: {
              type: 'number',
              description: 'The ID of the todo task to delete'
            }
          },
          required: ['id']
        }
      },
      {
        name: 'create_multiple_todos',
        description: 'Create multiple todo tasks at once from the user\'s provided list. IMPORTANT: Use the EXACT task titles and descriptions from the user\'s message. Do NOT substitute with example tasks. When the user provides a bulleted or numbered list of tasks, extract each one and create it exactly as written.',
        input_schema: {
          type: 'object',
          properties: {
            todos: {
              type: 'array',
              description: 'Array of todo tasks to create',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string', description: 'The title of the todo task' },
                  description: { type: 'string', description: 'Optional brief description' },
                  details: { type: 'string', description: 'Optional detailed information, time windows, notes' },
                  parent_id: { type: 'number', description: 'Optional parent task ID if this is a subtask' },
                  category_id: { type: 'number', description: 'Optional category ID' },
                  status: { type: 'string', enum: ['pending', 'in_progress', 'completed', 'hidden'], description: 'Task status (default: pending)' },
                  priority: { type: 'number', description: 'Priority level (0-10)', default: 0 },
                  due_date: { type: 'string', description: 'Optional due date in ISO 8601 format' }
                },
                required: ['title']
              }
            }
          },
          required: ['todos']
        }
      }
    ];

    const message = await anthropic.messages.create({
      model: 'claude-3-haiku-20240307',
      max_tokens: 4096,
      system: systemPrompt,
      tools,
      messages: [
        {
          role: 'user',
          content: prompt + contextMessage
        }
      ]
    });

    // Check if Claude wants to use tools
    const toolUse = message.content.find(c => c.type === 'tool_use');
    if (toolUse) {
      // Return the tool call for user approval
      return {
        type: 'tool_use',
        tool_name: (toolUse as any).name,
        tool_input: (toolUse as any).input,
        text: message.content.find(c => c.type === 'text') ? (message.content.find(c => c.type === 'text') as any).text : ''
      };
    }

    const textContent = message.content.find(c => c.type === 'text');
    return {
      type: 'text',
      text: textContent ? (textContent as any).text : 'No response'
    };
  } catch (error: any) {
    console.error('Claude API error:', error);
    throw error;
  }
});

// Execute approved tool call
ipcMain.handle('claude:executeTool', async (_event, toolName: string, toolInput: any) => {
  try {
    console.log(`[Claude] Executing tool: ${toolName}`, toolInput);

    switch (toolName) {
      case 'create_todo':
        const newTodo = queries.createTodo({
          title: toolInput.title,
          description: toolInput.description || null,
          details: toolInput.details || null,
          parent_id: toolInput.parent_id || null,
          category_id: toolInput.category_id || null,
          status: toolInput.status || 'pending',
          priority: toolInput.priority || 0,
          due_date: toolInput.due_date || null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        });
        return { success: true, result: newTodo };

      case 'update_todo':
        const updates: any = {
          updated_at: new Date().toISOString()
        };

        // Only include fields that are provided
        if (toolInput.title !== undefined) updates.title = toolInput.title;
        if (toolInput.description !== undefined) updates.description = toolInput.description;
        if (toolInput.details !== undefined) updates.details = toolInput.details;
        if (toolInput.parent_id !== undefined) updates.parent_id = toolInput.parent_id;
        if (toolInput.category_id !== undefined) updates.category_id = toolInput.category_id;
        if (toolInput.status !== undefined) updates.status = toolInput.status;
        if (toolInput.priority !== undefined) updates.priority = toolInput.priority;
        if (toolInput.due_date !== undefined) updates.due_date = toolInput.due_date;

        queries.updateTodo(toolInput.id, updates);
        return { success: true, result: { id: toolInput.id } };

      case 'delete_todo':
        queries.deleteTodo(toolInput.id);
        return { success: true, result: { id: toolInput.id } };

      case 'create_multiple_todos':
        const createdTodos = [];
        for (const todoInput of toolInput.todos) {
          const todo = queries.createTodo({
            title: todoInput.title,
            description: todoInput.description || null,
            details: todoInput.details || null,
            parent_id: todoInput.parent_id || null,
            category_id: todoInput.category_id || null,
            status: todoInput.status || 'pending',
            priority: todoInput.priority || 0,
            due_date: todoInput.due_date || null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          });
          createdTodos.push(todo);
        }
        return { success: true, result: { count: createdTodos.length, todos: createdTodos } };

      default:
        throw new Error(`Unknown tool: ${toolName}`);
    }
  } catch (error: any) {
    console.error('[Claude] Tool execution error:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('claude:saveApiKey', async (_event, apiKey: string) => {
  try {
    console.log('[Claude] Attempting to save API key...');

    // Check if encryption is available
    if (!safeStorage.isEncryptionAvailable()) {
      console.error('[Claude] Encryption is not available on this system');
      throw new Error('Secure storage is not available on this system');
    }

    // Test the API key first with a basic model
    console.log('[Claude] Testing API key with Anthropic...');
    const anthropic = new Anthropic({ apiKey });
    try {
      await anthropic.messages.create({
        model: 'claude-3-haiku-20240307',
        max_tokens: 10,
        messages: [{ role: 'user', content: 'Hi' }]
      });
      console.log('[Claude] API key validated successfully with Haiku');
    } catch (testError: any) {
      // Try with an even older model as fallback
      console.log('[Claude] Haiku not available, trying Sonnet 3...');
      await anthropic.messages.create({
        model: 'claude-3-sonnet-20240229',
        max_tokens: 10,
        messages: [{ role: 'user', content: 'Hi' }]
      });
      console.log('[Claude] API key validated successfully with Sonnet 3');
    }

    // If successful, encrypt and save
    const encrypted = safeStorage.encryptString(apiKey);
    const encryptedBase64 = encrypted.toString('base64');
    console.log('[Claude] Encrypted key length:', encryptedBase64.length);

    queries.setSetting('claude_api_key', encryptedBase64);
    console.log('[Claude] API key saved to database');

    // Verify it was saved
    const saved = queries.getSetting('claude_api_key');
    if (!saved) {
      throw new Error('Failed to save API key to database');
    }
    console.log('[Claude] Verified API key was saved successfully');

    return { success: true };
  } catch (error: any) {
    console.error('[Claude] Error saving API key:', error);
    if (error.message.includes('Secure storage')) {
      throw error;
    }
    throw new Error('Invalid API key or connection error: ' + error.message);
  }
});

ipcMain.handle('claude:hasApiKey', async () => {
  try {
    const value = queries.getSetting('claude_api_key');
    console.log('[Claude] hasApiKey check - value exists:', value !== null && value !== undefined && value !== '');
    return value !== null && value !== undefined && value !== '';
  } catch (error) {
    console.error('[Claude] Error checking API key:', error);
    return false;
  }
});

ipcMain.handle('claude:removeApiKey', async () => {
  queries.deleteSetting('claude_api_key');
});

// Google Calendar Integration handlers

/**
 * Authenticate with Google using a BrowserWindow OAuth flow
 * Opens a new window, intercepts the redirect URL, and completes authentication automatically
 */
ipcMain.handle('google:authenticate', async () => {
  try {
    if (!googleAuthService) {
      throw new Error('Google auth service not initialized');
    }

    return await new Promise((resolve, reject) => {
      const authUrl = googleAuthService.getAuthorizationUrl();
      let isResolved = false; // Track if we've already resolved/rejected

      // Create OAuth window
      const authWindow = new BrowserWindow({
        width: 500,
        height: 700,
        show: true,
        modal: true,
        parent: mainWindow || undefined,
        title: 'Sign in with Google',
        autoHideMenuBar: true,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
        },
      });

      authWindow.loadURL(authUrl);

      // Function to handle successful code extraction
      const handleAuthCode = async (url: string, source: string) => {
        if (isResolved) return false; // Already handled

        console.log(`[Google] Checking URL from ${source}:`, url);
        const code = googleAuthService.extractCodeFromUrl(url);
        if (code) {
          console.log('[Google] Authorization code received from', source);
          isResolved = true;
          authWindow.close();

          try {
            await googleAuthService.completeAuthorization(code);
            console.log('[Google] Authorization completed successfully');
            resolve({ success: true });
          } catch (error: any) {
            console.error('[Google] Error completing authorization:', error);
            reject(new Error(`Failed to complete authorization: ${error.message}`));
          }
          return true;
        }
        return false;
      };

      // Listen for all navigation events
      authWindow.webContents.on('will-redirect', async (_event, url) => {
        await handleAuthCode(url, 'will-redirect');
      });

      authWindow.webContents.on('did-navigate', async (_event, url) => {
        await handleAuthCode(url, 'did-navigate');
      });

      authWindow.webContents.on('did-navigate-in-page', async (_event, url) => {
        await handleAuthCode(url, 'did-navigate-in-page');
      });

      // Also check URL changes
      authWindow.webContents.on('did-finish-load', async () => {
        const currentUrl = authWindow.webContents.getURL();
        await handleAuthCode(currentUrl, 'did-finish-load');
      });

      // Handle window close
      authWindow.on('closed', () => {
        if (!isResolved) {
          isResolved = true;
          reject(new Error('Authentication window was closed by user'));
        }
      });
    });
  } catch (error: any) {
    console.error('[Google] Error during authentication:', error);
    throw error;
  }
});

ipcMain.handle('google:disconnect', async () => {
  try {
    if (!googleAuthService) {
      throw new Error('Google auth service not initialized');
    }

    console.log('[Google] Disconnecting account');
    await googleAuthService.disconnect();
    console.log('[Google] Disconnected successfully');

    return { success: true };
  } catch (error: any) {
    console.error('[Google] Error disconnecting:', error);
    throw error;
  }
});

ipcMain.handle('google:getAuthStatus', async () => {
  try {
    if (!googleAuthService) {
      return { isAuthenticated: false };
    }

    return await googleAuthService.getAuthStatus();
  } catch (error: any) {
    console.error('[Google] Error checking auth status:', error);
    return { isAuthenticated: false };
  }
});

// Notification handlers
ipcMain.handle('notification:show', async (_event, options: { title: string, body: string, silent?: boolean, urgency?: string }) => {
  try {
    console.log('[Notifications] Showing notification:', options.title);
    const notification = new Notification({
      title: options.title,
      body: options.body,
      sound: options.silent ? undefined : 'default',
      urgency: (options.urgency as 'normal' | 'critical' | 'low') || 'normal'
    });
    notification.show();
    console.log('[Notifications] Notification shown successfully');
  } catch (error) {
    console.error('[Notifications] Error showing notification:', error);
    throw error;
  }
});

ipcMain.handle('notification:requestPermission', async () => {
  return 'granted';
});

ipcMain.handle('notification:getSettings', async () => {
  try {
    return {
      enabled: queries.getSetting('notifications_enabled') !== 'false',
      sound: queries.getSetting('notifications_sound') !== 'false',
      urgency: queries.getSetting('notifications_urgency') || 'normal'
    };
  } catch (error) {
    console.error('[Notifications] Error getting settings:', error);
    return {
      enabled: false,
      sound: false,
      urgency: 'normal'
    };
  }
});

ipcMain.handle('notification:saveSettings', async (_event, settings: { enabled: boolean, sound: boolean, urgency: string }) => {
  try {
    queries.setSetting('notifications_enabled', settings.enabled ? 'true' : 'false');
    queries.setSetting('notifications_sound', settings.sound ? 'true' : 'false');
    queries.setSetting('notifications_urgency', settings.urgency);
    console.log('[Notifications] Settings saved (notifications disabled):', settings);
  } catch (error) {
    console.error('[Notifications] Error saving settings:', error);
    throw error;
  }
});

// Window handlers
ipcMain.handle('window:openSettings', async () => {
  createSettingsWindow();
});

ipcMain.handle('window:openPopup', async () => {
  createPopupWindow();
});

ipcMain.handle('window:closePopup', async () => {
  popupWindow?.close();
});

ipcMain.handle('window:minimize', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  win?.minimize();
});

ipcMain.handle('window:maximize', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win?.isMaximized()) {
    win?.unmaximize();
  } else {
    win?.maximize();
  }
});

ipcMain.handle('window:close', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  win?.close();
});

// System handlers
ipcMain.handle('system:getAutoLaunch', async () => {
  return await autoLauncher.isEnabled();
});

ipcMain.handle('system:setAutoLaunch', async (_event, enabled: boolean) => {
  if (enabled) {
    await autoLauncher.enable();
  } else {
    await autoLauncher.disable();
  }
});

ipcMain.handle('system:quit', async () => {
  app.isQuitting = true;
  app.quit();
});

// ===== PLATE SCHEDULER =====

function scheduleMidnightPlateClear(): void {
  const now = new Date();
  const midnight = new Date();
  midnight.setHours(24, 0, 0, 0); // Next midnight

  const msUntilMidnight = midnight.getTime() - now.getTime();

  console.log(`[Plate] Scheduling plate clear in ${Math.round(msUntilMidnight / 1000 / 60)} minutes (at midnight)`);

  setTimeout(() => {
    console.log('[Plate] Clearing plate at midnight');
    queries.clearPlate();

    // Notify all windows that plate was cleared
    BrowserWindow.getAllWindows().forEach(win => {
      win.webContents.send('plate:cleared');
    });

    // Schedule next midnight clear
    scheduleMidnightPlateClear();
  }, msUntilMidnight);
}

// ===== APP LIFECYCLE =====

app.whenReady().then(async () => {
  // Initialize logging service first
  const loggingService = initLoggingService();
  console.log('[Main] Logging service initialized');

  // Initialize database
  const db = initDatabase();

  // Initialize Google Auth Service
  googleAuthService = new GoogleAuthService(db);
  console.log('[Google] Auth service initialized');

  // Start REST API server
  await startApiServer(3456);

  // Create main window
  createMainWindow();

  // Create system tray
  createTray();

  // Start notification checker (check every minute)
  setInterval(checkNotifications, 60000);
  // Check immediately on start
  checkNotifications();

  // Schedule midnight plate clear
  scheduleMidnightPlateClear();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  // Don't quit on macOS when all windows are closed
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  app.isQuitting = true;
});

app.on('will-quit', async () => {
  // Cleanup
  await stopApiServer();
  closeDatabase();
  shutdownLoggingService();
});

// Extend the app object to track quitting state
declare module 'electron' {
  interface App {
    isQuitting?: boolean;
  }
}
