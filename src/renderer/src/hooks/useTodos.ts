import { useState, useEffect, useCallback } from 'react';

const API_BASE = 'http://127.0.0.1:3456/api';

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
  children?: Todo[];
  is_on_plate?: number;
  plate_order?: number;
  plate_added_at?: string;
}

export interface Category {
  id?: number;
  name: string;
  color?: string;
  icon?: string;
}

export function useTodos() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchTodos = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE}/todos/root`);
      if (!response.ok) throw new Error('Failed to fetch todos');
      const data = await response.json();
      setTodos(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchTodoTree = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE}/todos/tree`);
      if (!response.ok) throw new Error('Failed to fetch todo tree');
      const data = await response.json();
      setTodos(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const createTodo = useCallback(async (todo: Todo) => {
    try {
      const response = await fetch(`${API_BASE}/todos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(todo)
      });
      if (!response.ok) throw new Error('Failed to create todo');
      await fetchTodoTree();
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  }, [fetchTodoTree]);

  const updateTodo = useCallback(async (id: number, updates: Partial<Todo>) => {
    try {
      const response = await fetch(`${API_BASE}/todos/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates)
      });
      if (!response.ok) throw new Error('Failed to update todo');
      await fetchTodoTree();
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  }, [fetchTodoTree]);

  const completeTodo = useCallback(async (id: number) => {
    try {
      const response = await fetch(`${API_BASE}/todos/${id}/complete`, {
        method: 'POST'
      });
      if (!response.ok) throw new Error('Failed to complete todo');
      await fetchTodoTree();
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  }, [fetchTodoTree]);

  const deleteTodo = useCallback(async (id: number) => {
    try {
      const response = await fetch(`${API_BASE}/todos/${id}`, {
        method: 'DELETE'
      });
      if (!response.ok) throw new Error('Failed to delete todo');
      await fetchTodoTree();
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  }, [fetchTodoTree]);

  useEffect(() => {
    fetchTodoTree();
  }, [fetchTodoTree]);

  return {
    todos,
    loading,
    error,
    fetchTodos,
    fetchTodoTree,
    createTodo,
    updateTodo,
    completeTodo,
    deleteTodo
  };
}

export function useCategories() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchCategories = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE}/categories`);
      if (!response.ok) throw new Error('Failed to fetch categories');
      const data = await response.json();
      setCategories(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const createCategory = useCallback(async (category: Category) => {
    try {
      const response = await fetch(`${API_BASE}/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(category)
      });
      if (!response.ok) throw new Error('Failed to create category');
      await fetchCategories();
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  }, [fetchCategories]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  return {
    categories,
    loading,
    error,
    fetchCategories,
    createCategory
  };
}

export function usePlate() {
  const [plateTodos, setPlateTodos] = useState<Todo[]>([]);
  const [plateCount, setPlateCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPlate = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE}/todos/plate`);
      if (!response.ok) throw new Error('Failed to fetch plate');
      const data = await response.json();
      setPlateTodos(data);
      setPlateCount(data.length);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchPlateCount = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE}/todos/plate/count`);
      if (!response.ok) throw new Error('Failed to fetch plate count');
      const data = await response.json();
      setPlateCount(data.count);
    } catch (err: any) {
      setError(err.message);
    }
  }, []);

  const addToPlate = useCallback(async (todoId: number, order?: number) => {
    // Optimistically fetch the todo and add it to local state immediately
    try {
      const todoResponse = await fetch(`${API_BASE}/todos/${todoId}`);
      if (todoResponse.ok) {
        const todo = await todoResponse.json();
        setPlateTodos(prev => [...prev, { ...todo, is_on_plate: 1 }]);
        setPlateCount(prev => prev + 1);
      }
    } catch (err) {
      console.error('Failed to fetch todo for optimistic update:', err);
    }

    try {
      const response = await fetch(`${API_BASE}/todos/${todoId}/plate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order })
      });
      if (!response.ok) throw new Error('Failed to add to plate');
      await fetchPlate(); // Refresh to get correct server state
    } catch (err: any) {
      setError(err.message);
      await fetchPlate(); // Revert optimistic update on error
      throw err;
    }
  }, [fetchPlate]);

  const removeFromPlate = useCallback(async (todoId: number) => {
    try {
      const response = await fetch(`${API_BASE}/todos/${todoId}/plate`, {
        method: 'DELETE'
      });
      if (!response.ok) throw new Error('Failed to remove from plate');
      await fetchPlate();
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  }, [fetchPlate]);

  const reorderPlate = useCallback(async (todoId: number, newOrder: number) => {
    try {
      const response = await fetch(`${API_BASE}/todos/${todoId}/plate/order`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order: newOrder })
      });
      if (!response.ok) throw new Error('Failed to reorder plate');
      await fetchPlate();
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  }, [fetchPlate]);

  const clearPlate = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE}/todos/plate/clear`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      if (!response.ok) throw new Error('Failed to clear plate');
      await fetchPlate();
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  }, [fetchPlate]);

  useEffect(() => {
    fetchPlate();

    // Listen for plate:cleared event from main process
    const handlePlateCleared = () => {
      fetchPlate();
    };

    window.addEventListener('plate:cleared', handlePlateCleared);

    return () => {
      window.removeEventListener('plate:cleared', handlePlateCleared);
    };
  }, [fetchPlate]);

  return {
    plateTodos,
    plateCount,
    loading,
    error,
    fetchPlate,
    fetchPlateCount,
    addToPlate,
    removeFromPlate,
    reorderPlate,
    clearPlate
  };
}
