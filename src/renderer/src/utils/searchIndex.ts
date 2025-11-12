import Fuse from 'fuse.js';
import { Todo, Metric } from '../store/api';
import dayjs from 'dayjs';

export type SearchResultType = 'navigation' | 'todo' | 'calendar' | 'metric' | 'setting' | 'action' | 'note';

export interface Note {
  id: string;
  title: string;
  content: string;
  path: string;
  folder: string;
  created_at: string;
  updated_at: string;
}

export interface Folder {
  id: string;
  name: string;
  path: string;
  parent: string | null;
  children: Folder[];
  notes: Note[];
}

export interface SearchResult {
  id: string;
  type: SearchResultType;
  title: string;
  subtitle?: string;
  description?: string;
  icon?: string;
  path?: string;
  action?: () => void;
  metadata?: any;
}

export interface SearchIndexData {
  todos: Todo[];
  metrics: Metric[];
  notes?: Folder | null;
}

// Navigation items that are always searchable
const navigationItems: SearchResult[] = [
  {
    id: 'nav-main',
    type: 'navigation',
    title: 'Main',
    subtitle: 'Todo list',
    icon: '📝',
    path: '/',
  },
  {
    id: 'nav-plate',
    type: 'navigation',
    title: "Today's Plate",
    subtitle: 'Daily focus tasks',
    icon: '🍽️',
    path: '/plate',
  },
  {
    id: 'nav-calendar',
    type: 'navigation',
    title: 'Calendar',
    subtitle: 'View tasks by date',
    icon: '📅',
    path: '/calendar',
  },
  {
    id: 'nav-timeline',
    type: 'navigation',
    title: 'Timeline',
    subtitle: 'Chronological view',
    icon: '⏳',
    path: '/timeline',
  },
  {
    id: 'nav-metrics',
    type: 'navigation',
    title: 'Metrics',
    subtitle: 'Track your progress',
    icon: '📊',
    path: '/metrics',
  },
  {
    id: 'nav-notes',
    type: 'navigation',
    title: 'Notes',
    subtitle: 'Your notes',
    icon: '📓',
    path: '/notes',
  },
  {
    id: 'nav-completed',
    type: 'navigation',
    title: 'Completed',
    subtitle: 'Finished tasks',
    icon: '✅',
    path: '/completed',
  },
  {
    id: 'nav-archived',
    type: 'navigation',
    title: 'Archived',
    subtitle: 'Hidden tasks',
    icon: '📦',
    path: '/archived',
  },
  {
    id: 'nav-settings',
    type: 'navigation',
    title: 'Settings',
    subtitle: 'Configure app',
    icon: '⚙️',
    path: '/settings',
  },
];

// Settings items that are searchable
const settingsItems: SearchResult[] = [
  {
    id: 'setting-claude',
    type: 'setting',
    title: 'Claude API Settings',
    subtitle: 'Configure AI assistant',
    icon: '🤖',
    path: '/settings',
    metadata: { section: 'claude' },
  },
  {
    id: 'setting-google',
    type: 'setting',
    title: 'Google Calendar Sync',
    subtitle: 'Sync with Google Calendar & Tasks',
    icon: '📆',
    path: '/settings',
    metadata: { section: 'google' },
  },
  {
    id: 'setting-startup',
    type: 'setting',
    title: 'Startup Settings',
    subtitle: 'Auto-launch on startup',
    icon: '🚀',
    path: '/settings',
    metadata: { section: 'startup' },
  },
  {
    id: 'setting-notifications',
    type: 'setting',
    title: 'Notification Settings',
    subtitle: 'Configure notifications',
    icon: '🔔',
    path: '/settings',
    metadata: { section: 'notifications' },
  },
  {
    id: 'setting-defaults',
    type: 'setting',
    title: 'Default Values',
    subtitle: 'Default category, status, priority',
    icon: '🎯',
    path: '/settings',
    metadata: { section: 'defaults' },
  },
  {
    id: 'setting-hotkeys',
    type: 'setting',
    title: 'Keyboard Shortcuts',
    subtitle: 'Configure hotkeys',
    icon: '⌨️',
    path: '/settings',
    metadata: { section: 'hotkeys' },
  },
];

// Build actions list
export function getActionItems(handlers: {
  onNewTodo?: () => void;
  onRecordMetric?: () => void;
}): SearchResult[] {
  const actions: SearchResult[] = [];

  if (handlers.onNewTodo) {
    actions.push({
      id: 'action-new-todo',
      type: 'action',
      title: 'Create New Todo',
      subtitle: 'Add a new task',
      icon: '➕',
      action: handlers.onNewTodo,
    });
  }

  if (handlers.onRecordMetric) {
    actions.push({
      id: 'action-record-metric',
      type: 'action',
      title: 'Record Metric Data',
      subtitle: 'Log a metric value',
      icon: '📈',
      action: handlers.onRecordMetric,
    });
  }

  actions.push({
    id: 'action-view-plate',
    type: 'action',
    title: "View Today's Plate",
    subtitle: 'See your daily focus',
    icon: '🍽️',
    path: '/plate',
  });

  return actions;
}

// Flatten todo tree
function flattenTodos(todos: Todo[]): Todo[] {
  const result: Todo[] = [];
  const flatten = (items: Todo[]) => {
    items.forEach((todo) => {
      result.push(todo);
      if (todo.children && todo.children.length > 0) {
        flatten(todo.children);
      }
    });
  };
  flatten(todos);
  return result;
}

// Convert todos to search results
function todosToSearchResults(todos: Todo[]): SearchResult[] {
  const flatTodos = flattenTodos(todos);

  return flatTodos.map((todo) => ({
    id: `todo-${todo.id}`,
    type: 'todo' as SearchResultType,
    title: todo.title,
    subtitle: todo.description || undefined,
    description: todo.details || undefined,
    icon: getStatusIcon(todo.status),
    path: '/',
    metadata: { todoId: todo.id, ...todo },
  }));
}

// Convert metrics to search results
function metricsToSearchResults(metrics: Metric[]): SearchResult[] {
  return metrics.map((metric) => ({
    id: `metric-${metric.id}`,
    type: 'metric' as SearchResultType,
    title: metric.name,
    subtitle: metric.description || `${metric.category} metric`,
    icon: metric.icon || '📊',
    path: '/metrics',
    metadata: { metricId: metric.id, ...metric },
  }));
}

// Flatten folder tree to get all notes
function flattenNotes(folderTree: Folder | null): Note[] {
  if (!folderTree) return [];

  const result: Note[] = [];
  const flatten = (folder: Folder) => {
    result.push(...folder.notes);
    folder.children.forEach(child => flatten(child));
  };
  flatten(folderTree);
  return result;
}

// Convert notes to search results
function notesToSearchResults(folderTree: Folder | null): SearchResult[] {
  const flatNotes = flattenNotes(folderTree);

  return flatNotes.map((note) => ({
    id: `note-${note.id}`,
    type: 'note' as SearchResultType,
    title: note.title,
    subtitle: note.folder !== '/' ? `📁 ${note.folder}` : undefined,
    description: note.content.substring(0, 200), // First 200 chars for search
    icon: '📓',
    path: '/notes',
    metadata: { noteId: note.id, ...note },
  }));
}

// Get calendar search results (dates with tasks)
function getCalendarResults(todos: Todo[]): SearchResult[] {
  const flatTodos = flattenTodos(todos);

  // Group todos by date
  const todosByDate = new Map<string, Todo[]>();

  flatTodos.forEach((todo) => {
    if (todo.due_date) {
      const date = dayjs(todo.due_date).format('YYYY-MM-DD');
      if (!todosByDate.has(date)) {
        todosByDate.set(date, []);
      }
      todosByDate.get(date)!.push(todo);
    }
  });

  // Create search results for each date
  const results: SearchResult[] = [];

  todosByDate.forEach((todos, date) => {
    const dateObj = dayjs(date);
    const taskCount = todos.length;

    // Include multiple date formats for better search matching
    const searchableFormats = [
      dateObj.format('MMMM D, YYYY'),      // December 10, 2025
      dateObj.format('MMM D, YYYY'),       // Dec 10, 2025
      dateObj.format('MMMM D'),            // December 10
      dateObj.format('MMM D'),             // Dec 10
      dateObj.format('MM/DD/YYYY'),        // 12/10/2025
      dateObj.format('YYYY-MM-DD'),        // 2025-12-10
    ].join(' ');

    results.push({
      id: `calendar-${date}`,
      type: 'calendar',
      title: dateObj.format('MMMM D, YYYY'),
      subtitle: `${taskCount} task${taskCount !== 1 ? 's' : ''} due`,
      description: `${searchableFormats} - ${todos.map(t => t.title).join(', ')}`,
      icon: '📅',
      path: '/calendar',
      metadata: { date, todos },
    });
  });

  return results;
}

// Helper to get status icon
function getStatusIcon(status?: string): string {
  switch (status) {
    case 'completed':
      return '✅';
    case 'in_progress':
      return '🔄';
    case 'pending':
      return '⏸️';
    case 'hidden':
      return '📦';
    default:
      return '📝';
  }
}

// Build complete search index
export function buildSearchIndex(
  data: SearchIndexData,
  actionHandlers: { onNewTodo?: () => void; onRecordMetric?: () => void }
): SearchResult[] {
  const allResults: SearchResult[] = [
    ...navigationItems,
    ...todosToSearchResults(data.todos),
    ...metricsToSearchResults(data.metrics),
    ...notesToSearchResults(data.notes ?? null),
    ...getCalendarResults(data.todos),
    ...settingsItems,
    ...getActionItems(actionHandlers),
  ];

  return allResults;
}

// Create Fuse.js instance for searching
export function createSearchEngine(searchResults: SearchResult[]) {
  return new Fuse(searchResults, {
    keys: [
      { name: 'title', weight: 3 },
      { name: 'subtitle', weight: 2 },
      { name: 'description', weight: 1 },
    ],
    threshold: 0.3,
    includeScore: true,
    minMatchCharLength: 2,
  });
}

// Search function
export function search(
  query: string,
  searchEngine: Fuse<SearchResult>
): SearchResult[] {
  if (!query || query.trim().length < 2) {
    return [];
  }

  const results = searchEngine.search(query);
  return results.map((result) => result.item);
}

// Group results by type
export function groupResultsByType(results: SearchResult[]): Map<SearchResultType, SearchResult[]> {
  const grouped = new Map<SearchResultType, SearchResult[]>();

  results.forEach((result) => {
    if (!grouped.has(result.type)) {
      grouped.set(result.type, []);
    }
    grouped.get(result.type)!.push(result);
  });

  return grouped;
}

// Get type label
export function getTypeLabel(type: SearchResultType): string {
  switch (type) {
    case 'navigation':
      return 'Navigation';
    case 'todo':
      return 'Tasks';
    case 'calendar':
      return 'Calendar';
    case 'metric':
      return 'Metrics';
    case 'setting':
      return 'Settings';
    case 'action':
      return 'Actions';
    case 'note':
      return 'Notes';
    default:
      return 'Other';
  }
}

// Get type color for visual distinction
export function getTypeColor(type: SearchResultType): string {
  switch (type) {
    case 'navigation':
      return '#1890ff';
    case 'todo':
      return '#52c41a';
    case 'calendar':
      return '#722ed1';
    case 'metric':
      return '#faad14';
    case 'setting':
      return '#13c2c2';
    case 'action':
      return '#eb2f96';
    case 'note':
      return '#f759ab';
    default:
      return '#8c8c8c';
  }
}
