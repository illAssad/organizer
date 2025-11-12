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
  google_sync_type?: 'task' | 'event' | 'both' | 'none';
}

export interface Category {
  id?: number;
  name: string;
  color?: string;
  icon?: string;
}

export interface Metric {
  id?: number;
  name: string;
  description?: string;
  category?: 'health' | 'financial' | 'productivity' | 'habit' | 'custom';
  unit?: string;
  metric_type?: 'number' | 'currency' | 'duration' | 'percentage' | 'boolean';
  target_value?: number;
  target_direction?: 'increase' | 'decrease' | 'maintain';
  color?: string;
  icon?: string;
  is_active?: number;
  display_order?: number;
  created_at?: string;
  updated_at?: string;
}

export interface MetricDataPoint {
  id?: number;
  metric_id: number;
  value: number;
  recorded_at?: string;
  notes?: string;
  created_at?: string;
}

export interface MetricGoal {
  id?: number;
  metric_id: number;
  target_value: number;
  target_date: string;
  description?: string;
  status?: 'active' | 'achieved' | 'missed' | 'abandoned';
  created_at?: string;
  updated_at?: string;
  achieved_at?: string;
}

export interface GoogleCalendar {
  id: string;
  summary: string;
  primary?: boolean;
}

export interface GoogleTaskList {
  id: string;
  title: string;
}

export interface GoogleSyncStatus {
  enabled: boolean;
  lastSync: string | null;
  nextSync: string | null;
  lastLog?: {
    syncType: string;
    startedAt: string;
    completedAt: string;
    todosSynced: number;
    calendarEventsSynced: number;
    tasksSynced: number;
    status: string;
    errors?: string;
  } | null;
}

export interface GoogleSyncResult {
  success: boolean;
  todosSynced: number;
  calendarEventsCreated: number;
  calendarEventsUpdated: number;
  tasksCreated: number;
  tasksUpdated: number;
  errors: string[];
}

export interface GoogleAuthStatus {
  isAuthenticated: boolean;
  email?: string;
  expiresAt?: number;
}

export interface HotkeySetting {
  id: number;
  action: string;
  hotkey: string;
  description?: string;
  enabled: boolean;
  created_at?: string;
  updated_at?: string;
}

export const todoApi = createApi({
  reducerPath: 'todoApi',
  baseQuery: fetchBaseQuery({ baseUrl: API_BASE }),
  tagTypes: ['Todos', 'Categories', 'Plate', 'Metrics', 'MetricData', 'MetricGoals', 'GoogleSync', 'GoogleAuth', 'Hotkeys'],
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

    // Metric endpoints
    getMetrics: builder.query<Metric[], void>({
      query: () => '/metrics',
      providesTags: ['Metrics'],
    }),
    getActiveMetrics: builder.query<Metric[], void>({
      query: () => '/metrics/active',
      providesTags: ['Metrics'],
    }),
    getMetric: builder.query<Metric, number>({
      query: (id) => `/metrics/${id}`,
      providesTags: (_result, _error, id) => [{ type: 'Metrics', id }],
    }),
    createMetric: builder.mutation<Metric, Partial<Metric>>({
      query: (metric) => ({
        url: '/metrics',
        method: 'POST',
        body: metric,
      }),
      invalidatesTags: ['Metrics'],
    }),
    updateMetric: builder.mutation<Metric, { id: number; updates: Partial<Metric> }>({
      query: ({ id, updates }) => ({
        url: `/metrics/${id}`,
        method: 'PUT',
        body: updates,
      }),
      invalidatesTags: ['Metrics'],
    }),
    deleteMetric: builder.mutation<void, number>({
      query: (id) => ({
        url: `/metrics/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Metrics', 'MetricData'],
    }),

    // Metric data point endpoints
    getMetricDataPoints: builder.query<MetricDataPoint[], { metricId: number; limit?: number }>({
      query: ({ metricId, limit }) => ({
        url: `/metric-data-points/metric/${metricId}`,
        params: limit ? { limit } : {},
      }),
      providesTags: (_result, _error, { metricId }) => [{ type: 'MetricData', id: metricId }],
    }),
    getMetricDataPointsByRange: builder.query<MetricDataPoint[], { metricId: number; start: string; end: string }>({
      query: ({ metricId, start, end }) => ({
        url: `/metric-data-points/metric/${metricId}/range`,
        params: { start, end },
      }),
      providesTags: (_result, _error, { metricId }) => [{ type: 'MetricData', id: metricId }],
    }),
    getLatestMetricValue: builder.query<MetricDataPoint, number>({
      query: (metricId) => `/metric-data-points/metric/${metricId}/latest`,
      providesTags: (_result, _error, metricId) => [{ type: 'MetricData', id: metricId }],
    }),
    createMetricDataPoint: builder.mutation<MetricDataPoint, Partial<MetricDataPoint>>({
      query: (dataPoint) => ({
        url: '/metric-data-points',
        method: 'POST',
        body: dataPoint,
      }),
      invalidatesTags: (_result, _error, dataPoint) => [
        { type: 'MetricData', id: dataPoint.metric_id },
      ],
    }),
    updateMetricDataPoint: builder.mutation<void, { id: number; updates: Partial<MetricDataPoint> }>({
      query: ({ id, updates }) => ({
        url: `/metric-data-points/${id}`,
        method: 'PUT',
        body: updates,
      }),
      invalidatesTags: (_result, _error, { updates }) => [
        { type: 'MetricData', id: updates.metric_id },
      ],
    }),
    deleteMetricDataPoint: builder.mutation<void, { id: number; metricId: number }>({
      query: ({ id }) => ({
        url: `/metric-data-points/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: (_result, _error, { metricId }) => [
        { type: 'MetricData', id: metricId },
      ],
    }),

    // Metric goal endpoints
    getMetricGoals: builder.query<MetricGoal[], number>({
      query: (metricId) => `/metric-goals/metric/${metricId}`,
      providesTags: (_result, _error, metricId) => [{ type: 'MetricGoals', id: metricId }],
    }),
    getActiveMetricGoals: builder.query<MetricGoal[], void>({
      query: () => '/metric-goals/active',
      providesTags: ['MetricGoals'],
    }),
    createMetricGoal: builder.mutation<MetricGoal, Partial<MetricGoal>>({
      query: (goal) => ({
        url: '/metric-goals',
        method: 'POST',
        body: goal,
      }),
      invalidatesTags: (_result, _error, goal) => [
        { type: 'MetricGoals', id: goal.metric_id },
      ],
    }),
    updateMetricGoal: builder.mutation<void, { id: number; updates: Partial<MetricGoal> }>({
      query: ({ id, updates }) => ({
        url: `/metric-goals/${id}`,
        method: 'PUT',
        body: updates,
      }),
      invalidatesTags: (_result, _error, { updates }) => [
        { type: 'MetricGoals', id: updates.metric_id },
      ],
    }),
    deleteMetricGoal: builder.mutation<void, { id: number; metricId: number }>({
      query: ({ id }) => ({
        url: `/metric-goals/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: (_result, _error, { metricId }) => [
        { type: 'MetricGoals', id: metricId },
      ],
    }),

    // Google Calendar Integration endpoints
    triggerGoogleSync: builder.mutation<GoogleSyncResult, void>({
      query: () => ({
        url: '/google/sync',
        method: 'POST',
      }),
      invalidatesTags: ['GoogleSync', 'Todos'],
    }),
    getGoogleSyncStatus: builder.query<GoogleSyncStatus, void>({
      query: () => '/google/sync/status',
      providesTags: ['GoogleSync'],
    }),
    getGoogleCalendars: builder.query<GoogleCalendar[], void>({
      query: () => '/google/calendars',
    }),
    getGoogleTaskLists: builder.query<GoogleTaskList[], void>({
      query: () => '/google/tasklists',
    }),
    updateGoogleSettings: builder.mutation<{ success: boolean }, { [key: string]: string }>({
      query: (settings) => ({
        url: '/google/settings',
        method: 'PUT',
        body: settings,
      }),
      invalidatesTags: ['GoogleSync'],
    }),
    getGoogleSettings: builder.query<{ [key: string]: string }, void>({
      query: () => '/google/settings',
      providesTags: ['GoogleSync'],
    }),

    // Hotkey endpoints
    getHotkeys: builder.query<HotkeySetting[], void>({
      query: () => '/hotkeys',
      providesTags: ['Hotkeys'],
    }),
    updateHotkey: builder.mutation<HotkeySetting, { id: number; hotkey?: string; enabled?: boolean }>({
      query: ({ id, ...body }) => ({
        url: `/hotkeys/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['Hotkeys'],
    }),
    resetHotkeys: builder.mutation<HotkeySetting[], void>({
      query: () => ({
        url: '/hotkeys/reset',
        method: 'POST',
      }),
      invalidatesTags: ['Hotkeys'],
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
  useGetMetricsQuery,
  useGetActiveMetricsQuery,
  useGetMetricQuery,
  useCreateMetricMutation,
  useUpdateMetricMutation,
  useDeleteMetricMutation,
  useGetMetricDataPointsQuery,
  useGetMetricDataPointsByRangeQuery,
  useGetLatestMetricValueQuery,
  useCreateMetricDataPointMutation,
  useUpdateMetricDataPointMutation,
  useDeleteMetricDataPointMutation,
  useGetMetricGoalsQuery,
  useGetActiveMetricGoalsQuery,
  useCreateMetricGoalMutation,
  useUpdateMetricGoalMutation,
  useDeleteMetricGoalMutation,
  useTriggerGoogleSyncMutation,
  useGetGoogleSyncStatusQuery,
  useGetGoogleCalendarsQuery,
  useGetGoogleTaskListsQuery,
  useUpdateGoogleSettingsMutation,
  useGetGoogleSettingsQuery,
  useGetHotkeysQuery,
  useUpdateHotkeyMutation,
  useResetHotkeysMutation,
} = todoApi;
