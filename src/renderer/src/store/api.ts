import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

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

export const todoApi = createApi({
  reducerPath: 'todoApi',
  baseQuery: fetchBaseQuery({ baseUrl: API_BASE }),
  tagTypes: ['Todos', 'Categories', 'Plate'],
  endpoints: (builder) => ({
    // Todo endpoints
    getTodoTree: builder.query<Todo[], void>({
      query: () => '/todos/tree',
      providesTags: ['Todos'],
    }),
    getTodo: builder.query<Todo, number>({
      query: (id) => `/todos/${id}`,
      providesTags: (_result, _error, id) => [{ type: 'Todos', id }],
    }),
    createTodo: builder.mutation<Todo, Partial<Todo>>({
      query: (todo) => ({
        url: '/todos',
        method: 'POST',
        body: todo,
      }),
      invalidatesTags: ['Todos'],
    }),
    updateTodo: builder.mutation<Todo, { id: number; updates: Partial<Todo> }>({
      query: ({ id, updates }) => ({
        url: `/todos/${id}`,
        method: 'PUT',
        body: updates,
      }),
      invalidatesTags: ['Todos'],
    }),
    completeTodo: builder.mutation<void, number>({
      query: (id) => ({
        url: `/todos/${id}/complete`,
        method: 'POST',
      }),
      invalidatesTags: ['Todos', 'Plate'],
    }),
    deleteTodo: builder.mutation<void, number>({
      query: (id) => ({
        url: `/todos/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Todos', 'Plate'],
    }),

    // Category endpoints
    getCategories: builder.query<Category[], void>({
      query: () => '/categories',
      providesTags: ['Categories'],
    }),
    createCategory: builder.mutation<Category, Category>({
      query: (category) => ({
        url: '/categories',
        method: 'POST',
        body: category,
      }),
      invalidatesTags: ['Categories'],
    }),

    // Plate endpoints
    getPlateTodos: builder.query<Todo[], void>({
      query: () => '/todos/plate',
      providesTags: ['Plate'],
    }),
    getPlateCount: builder.query<{ count: number }, void>({
      query: () => '/todos/plate/count',
      providesTags: ['Plate'],
    }),
    addToPlate: builder.mutation<void, { todoId: number; order?: number }>({
      query: ({ todoId, order }) => ({
        url: `/todos/${todoId}/plate`,
        method: 'POST',
        body: { order },
      }),
      // Optimistic update
      async onQueryStarted({ todoId }, { dispatch, queryFulfilled }) {
        // Optimistically update the plate todos list
        const patchResult = dispatch(
          todoApi.util.updateQueryData('getPlateTodos', undefined, (draft) => {
            // We'll add a placeholder - the real data will come from invalidation
            // This is just to trigger a UI update
          })
        );
        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
      invalidatesTags: ['Plate', 'Todos'],
    }),
    removeFromPlate: builder.mutation<void, number>({
      query: (todoId) => ({
        url: `/todos/${todoId}/plate`,
        method: 'DELETE',
      }),
      // Optimistic update
      async onQueryStarted(todoId, { dispatch, queryFulfilled }) {
        const patchResult = dispatch(
          todoApi.util.updateQueryData('getPlateTodos', undefined, (draft) => {
            return draft.filter(todo => todo.id !== todoId);
          })
        );
        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
      invalidatesTags: ['Plate', 'Todos'],
    }),
    reorderPlate: builder.mutation<void, { todoId: number; newOrder: number }>({
      query: ({ todoId, newOrder }) => ({
        url: `/todos/${todoId}/plate/order`,
        method: 'PATCH',
        body: { order: newOrder },
      }),
      invalidatesTags: ['Plate'],
    }),
    clearPlate: builder.mutation<void, void>({
      query: () => ({
        url: '/todos/plate/clear',
        method: 'POST',
        body: {},
      }),
      invalidatesTags: ['Plate', 'Todos'],
    }),
  }),
});

export const {
  useGetTodoTreeQuery,
  useGetTodoQuery,
  useCreateTodoMutation,
  useUpdateTodoMutation,
  useCompleteTodoMutation,
  useDeleteTodoMutation,
  useGetCategoriesQuery,
  useCreateCategoryMutation,
  useGetPlateTodosQuery,
  useGetPlateCountQuery,
  useAddToPlateMutation,
  useRemoveFromPlateMutation,
  useReorderPlateMutation,
  useClearPlateMutation,
} = todoApi;
