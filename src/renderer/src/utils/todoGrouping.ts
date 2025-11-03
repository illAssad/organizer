import { Todo } from '../components/TodoCard';
import { Category } from '../store/api';
import dayjs from 'dayjs';

export type GroupOption = 'category' | 'status' | 'priority_level' | 'due_date_range' | 'none';

export interface TodoGroup {
  name: string;
  todos: Todo[];
  count: number;
  color?: string;
}

export function groupTodos(
  todos: Todo[],
  groupBy: GroupOption,
  categories?: Category[]
): TodoGroup[] {
  if (groupBy === 'none') {
    return [{ name: 'All Todos', todos, count: todos.length }];
  }

  switch (groupBy) {
    case 'category':
      return groupByCategory(todos, categories || []);
    case 'status':
      return groupByStatus(todos);
    case 'priority_level':
      return groupByPriorityLevel(todos);
    case 'due_date_range':
      return groupByDueDateRange(todos);
    default:
      return [{ name: 'All Todos', todos, count: todos.length }];
  }
}

export function groupByCategory(todos: Todo[], categories: Category[]): TodoGroup[] {
  const groups: TodoGroup[] = [];

  // Group by each category
  categories.forEach(category => {
    const categoryTodos = todos.filter(todo => todo.category_id === category.id);
    if (categoryTodos.length > 0) {
      groups.push({
        name: `${category.icon} ${category.name}`,
        todos: categoryTodos,
        count: categoryTodos.length,
        color: category.color
      });
    }
  });

  // Uncategorized todos
  const uncategorized = todos.filter(todo => !todo.category_id);
  if (uncategorized.length > 0) {
    groups.push({
      name: '📂 Uncategorized',
      todos: uncategorized,
      count: uncategorized.length
    });
  }

  return groups;
}

export function groupByStatus(todos: Todo[]): TodoGroup[] {
  const statusOrder = ['pending', 'in_progress', 'completed', 'hidden'];
  const statusLabels = {
    pending: '⏳ Pending',
    in_progress: '🔄 In Progress',
    completed: '✅ Completed',
    hidden: '👻 Hidden'
  };
  const statusColors = {
    pending: 'orange',
    in_progress: 'blue',
    completed: 'green',
    hidden: 'gray'
  };

  return statusOrder.map(status => {
    const statusTodos = todos.filter(todo => todo.status === status);
    return {
      name: statusLabels[status as keyof typeof statusLabels],
      todos: statusTodos,
      count: statusTodos.length,
      color: statusColors[status as keyof typeof statusColors]
    };
  }).filter(group => group.count > 0);
}

export function groupByPriorityLevel(todos: Todo[]): TodoGroup[] {
  const groups: TodoGroup[] = [];

  // High Priority (7-10)
  const high = todos.filter(todo => (todo.priority || 0) >= 7);
  if (high.length > 0) {
    groups.push({
      name: '🔴 High Priority (7-10)',
      todos: high,
      count: high.length,
      color: 'red'
    });
  }

  // Medium Priority (4-6)
  const medium = todos.filter(todo => {
    const p = todo.priority || 0;
    return p >= 4 && p < 7;
  });
  if (medium.length > 0) {
    groups.push({
      name: '🟡 Medium Priority (4-6)',
      todos: medium,
      count: medium.length,
      color: 'orange'
    });
  }

  // Low Priority (1-3)
  const low = todos.filter(todo => {
    const p = todo.priority || 0;
    return p > 0 && p < 4;
  });
  if (low.length > 0) {
    groups.push({
      name: '🔵 Low Priority (1-3)',
      todos: low,
      count: low.length,
      color: 'blue'
    });
  }

  // No Priority (0)
  const none = todos.filter(todo => (todo.priority || 0) === 0);
  if (none.length > 0) {
    groups.push({
      name: '⚪ No Priority',
      todos: none,
      count: none.length,
      color: 'default'
    });
  }

  return groups;
}

export function groupByDueDateRange(todos: Todo[]): TodoGroup[] {
  const groups: TodoGroup[] = [];
  const now = dayjs();

  // Overdue
  const overdue = todos.filter(todo => {
    if (!todo.due_date) return false;
    return dayjs(todo.due_date).isBefore(now, 'day');
  });
  if (overdue.length > 0) {
    groups.push({
      name: '🔴 Overdue',
      todos: overdue,
      count: overdue.length,
      color: 'red'
    });
  }

  // Today
  const today = todos.filter(todo => {
    if (!todo.due_date) return false;
    return dayjs(todo.due_date).isSame(now, 'day');
  });
  if (today.length > 0) {
    groups.push({
      name: '📅 Today',
      todos: today,
      count: today.length,
      color: 'blue'
    });
  }

  // This Week (next 7 days, excluding today)
  const thisWeek = todos.filter(todo => {
    if (!todo.due_date) return false;
    const dueDate = dayjs(todo.due_date);
    return dueDate.isAfter(now, 'day') && dueDate.isBefore(now.add(7, 'days'), 'day');
  });
  if (thisWeek.length > 0) {
    groups.push({
      name: '📆 This Week',
      todos: thisWeek,
      count: thisWeek.length,
      color: 'green'
    });
  }

  // Later (more than 7 days from now)
  const later = todos.filter(todo => {
    if (!todo.due_date) return false;
    return dayjs(todo.due_date).isAfter(now.add(7, 'days'));
  });
  if (later.length > 0) {
    groups.push({
      name: '🗓️ Later',
      todos: later,
      count: later.length,
      color: 'default'
    });
  }

  // No Due Date
  const noDate = todos.filter(todo => !todo.due_date);
  if (noDate.length > 0) {
    groups.push({
      name: '📋 No Due Date',
      todos: noDate,
      count: noDate.length,
      color: 'default'
    });
  }

  return groups;
}
