import { Todo } from '../components/TodoCard';
import dayjs from 'dayjs';

export type SortOption = 'due_date' | 'priority' | 'created_date' | 'title' | 'none';

export function sortTodos(todos: Todo[], sortBy: SortOption): Todo[] {
  if (sortBy === 'none') return todos;

  const sorted = [...todos];

  switch (sortBy) {
    case 'due_date':
      return sortByDueDate(sorted);
    case 'priority':
      return sortByPriority(sorted);
    case 'created_date':
      return sortByCreatedDate(sorted);
    case 'title':
      return sortByTitle(sorted);
    default:
      return sorted;
  }
}

export function sortByDueDate(todos: Todo[]): Todo[] {
  return todos.sort((a, b) => {
    // Todos with no due date go to the end
    if (!a.due_date && !b.due_date) return 0;
    if (!a.due_date) return 1;
    if (!b.due_date) return -1;

    // Sort ascending (earliest first)
    return dayjs(a.due_date).diff(dayjs(b.due_date));
  });
}

export function sortByPriority(todos: Todo[]): Todo[] {
  return todos.sort((a, b) => {
    // Descending order (highest priority first)
    return (b.priority || 0) - (a.priority || 0);
  });
}

export function sortByCreatedDate(todos: Todo[]): Todo[] {
  return todos.sort((a, b) => {
    // Descending order (newest first)
    return dayjs(b.created_at).diff(dayjs(a.created_at));
  });
}

export function sortByTitle(todos: Todo[]): Todo[] {
  return todos.sort((a, b) => {
    // Alphabetical order A-Z
    return a.title.localeCompare(b.title);
  });
}

// Recursively sort todos and their children
export function sortTodosRecursive(todos: Todo[], sortBy: SortOption): Todo[] {
  const sorted = sortTodos(todos, sortBy);

  return sorted.map(todo => ({
    ...todo,
    children: todo.children ? sortTodosRecursive(todo.children, sortBy) : undefined
  }));
}
