import dayjs from 'dayjs';

export interface Todo {
  id: number;
  title: string;
  description?: string;
  status: 'pending' | 'in_progress' | 'completed' | 'hidden';
  priority: number;
  due_date?: string;
  created_at: string;
  category_id?: number;
}

export interface TimelineFilters {
  statuses: string[];
  categories: number[];
  includeUncategorized: boolean;
  priorityMin: number;
  priorityMax: number;
  dateRangeStart?: string;
  dateRangeEnd?: string;
}

export const defaultFilters: TimelineFilters = {
  statuses: ['pending', 'in_progress', 'completed'],
  categories: [],
  includeUncategorized: true,
  priorityMin: 0,
  priorityMax: 10,
  dateRangeStart: undefined,
  dateRangeEnd: undefined,
};

/**
 * Filter todos based on timeline filter criteria
 */
export function filterTodos(todos: Todo[], filters: TimelineFilters): Todo[] {
  return todos.filter(todo => {
    // Status filter
    if (!filters.statuses.includes(todo.status)) {
      return false;
    }

    // Category filter
    if (filters.categories.length > 0) {
      const hasCategory = todo.category_id && filters.categories.includes(todo.category_id);
      const isUncategorized = !todo.category_id && filters.includeUncategorized;
      if (!hasCategory && !isUncategorized) {
        return false;
      }
    }

    // Priority filter
    const priority = todo.priority || 0;
    if (priority < filters.priorityMin || priority > filters.priorityMax) {
      return false;
    }

    // Date range filter
    if (filters.dateRangeStart || filters.dateRangeEnd) {
      const dueDate = todo.due_date ? dayjs(todo.due_date) : dayjs(todo.created_at).add(7, 'days');

      if (filters.dateRangeStart) {
        const rangeStart = dayjs(filters.dateRangeStart).startOf('day');
        if (dueDate.isBefore(rangeStart)) {
          return false;
        }
      }

      if (filters.dateRangeEnd) {
        const rangeEnd = dayjs(filters.dateRangeEnd).endOf('day');
        if (dueDate.isAfter(rangeEnd)) {
          return false;
        }
      }
    }

    return true;
  });
}

/**
 * Get date range presets for quick filtering
 */
export function getDateRangePreset(preset: string): { start: string; end: string } | null {
  const now = dayjs();

  switch (preset) {
    case 'today':
      return {
        start: now.startOf('day').toISOString(),
        end: now.endOf('day').toISOString(),
      };
    case 'this_week':
      return {
        start: now.startOf('week').toISOString(),
        end: now.endOf('week').toISOString(),
      };
    case 'this_month':
      return {
        start: now.startOf('month').toISOString(),
        end: now.endOf('month').toISOString(),
      };
    case 'next_week':
      return {
        start: now.add(1, 'week').startOf('week').toISOString(),
        end: now.add(1, 'week').endOf('week').toISOString(),
      };
    case 'next_month':
      return {
        start: now.add(1, 'month').startOf('month').toISOString(),
        end: now.add(1, 'month').endOf('month').toISOString(),
      };
    default:
      return null;
  }
}

/**
 * Get priority level label
 */
export function getPriorityLevel(priority: number): string {
  if (priority >= 7) return 'High';
  if (priority >= 4) return 'Medium';
  if (priority >= 1) return 'Low';
  return 'None';
}

/**
 * Get priority color
 */
export function getPriorityColor(priority: number): string {
  if (priority >= 7) return '#ff4d4f'; // red
  if (priority >= 4) return '#faad14'; // orange
  if (priority >= 1) return '#52c41a'; // green
  return '#d9d9d9'; // gray
}

/**
 * Format date in compact style (M/D or M/D/YY)
 */
export function formatCompactDate(date: string | Date): string {
  const d = dayjs(date);
  const now = dayjs();

  // If same year, just show M/D
  if (d.year() === now.year()) {
    return d.format('M/D');
  }

  // If different year, show M/D/YY
  return d.format('M/D/YY');
}

/**
 * Format date with time for tooltips
 */
export function formatFullDate(date: string | Date): string {
  return dayjs(date).format('MMM D, YYYY h:mm A');
}

/**
 * Save filters to localStorage
 */
export function saveFilters(filters: TimelineFilters): void {
  localStorage.setItem('timelineFilters', JSON.stringify(filters));
}

/**
 * Load filters from localStorage
 */
export function loadFilters(): TimelineFilters {
  const saved = localStorage.getItem('timelineFilters');
  if (saved) {
    try {
      return JSON.parse(saved);
    } catch (e) {
      console.error('Failed to parse saved filters:', e);
    }
  }
  return defaultFilters;
}
