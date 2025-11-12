import Fastify, { FastifyInstance } from 'fastify';
import * as queries from '../database/queries.js';
import * as notes from '../services/notes.js';
import { getDatabase } from '../database/db.js';
import { NotificationService } from '../services/notifications.js';
import { CalendarSyncService } from '../services/calendarSyncService.js';
import { GoogleAuthService } from '../services/googleAuth.js';
import { GoogleCalendarClient } from '../services/googleCalendar.js';
import { GoogleTasksClient } from '../services/googleTasks.js';
import { getLoggingService } from '../services/loggingService.js';

let server: FastifyInstance | null = null;
let notificationService: NotificationService | null = null;
let calendarSyncService: CalendarSyncService | null = null;
let googleAuthService: GoogleAuthService | null = null;

export async function startApiServer(port: number = 3456): Promise<FastifyInstance> {
  if (server) return server;

  server = Fastify({
    logger: {
      level: 'info'
    }
  });

  // Enable CORS for localhost only
  server.addHook('onRequest', async (request, reply) => {
    const origin = request.headers.origin || 'http://localhost:5173';
    reply.header('Access-Control-Allow-Origin', origin);
    reply.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
    reply.header('Access-Control-Allow-Headers', 'Content-Type');
    reply.header('Access-Control-Allow-Credentials', 'true');

    if (request.method === 'OPTIONS') {
      reply.code(200).send();
    }
  });

  // Health check
  server.get('/health', async () => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  });

  // ===== TODO ENDPOINTS =====

  // Get all todos
  server.get('/api/todos', async () => {
    return queries.getAllTodos();
  });

  // Get root todos (no parent, for main view)
  server.get('/api/todos/root', async () => {
    return queries.getRootTodos();
  });

  // Get todo tree
  server.get('/api/todos/tree', async () => {
    return queries.getTodoTree();
  });

  // Get todos by status
  server.get<{ Querystring: { status: string } }>('/api/todos/status/:status', async (request) => {
    const { status } = request.params as { status: string };
    return queries.getTodosByStatus(status);
  });

  // Get single todo
  server.get<{ Params: { id: string } }>('/api/todos/:id', async (request, reply) => {
    const id = parseInt(request.params.id);
    const todo = queries.getTodoById(id);

    if (!todo) {
      reply.code(404).send({ error: 'Todo not found' });
      return;
    }

    return todo;
  });

  // Get child todos
  server.get<{ Params: { id: string } }>('/api/todos/:id/children', async (request) => {
    const id = parseInt(request.params.id);
    return queries.getChildTodos(id);
  });

  // Create todo
  server.post<{ Body: queries.Todo }>('/api/todos', async (request, reply) => {
    try {
      const id = queries.createTodo(request.body);
      const todo = queries.getTodoById(id);

      // Trigger real-time Google Calendar sync
      if (calendarSyncService) {
        calendarSyncService.syncSingleTodo(id).catch(err => {
          console.error('Real-time sync error on create:', err);
        });
      }

      reply.code(201).send(todo);
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Update todo
  server.put<{ Params: { id: string }; Body: Partial<queries.Todo> }>('/api/todos/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.updateTodo(id, request.body);
      const todo = queries.getTodoById(id);

      // Trigger real-time Google Calendar sync
      if (calendarSyncService) {
        calendarSyncService.syncSingleTodo(id).catch(err => {
          console.error('Real-time sync error on update:', err);
        });
      }

      return todo;
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Complete todo (special endpoint that triggers child promotion)
  server.post<{ Params: { id: string } }>('/api/todos/:id/complete', async (request) => {
    const id = parseInt(request.params.id);
    queries.completeTodo(id);

    // Trigger real-time Google Calendar sync
    if (calendarSyncService) {
      calendarSyncService.syncSingleTodo(id).catch(err => {
        console.error('Real-time sync error on complete:', err);
      });
    }

    return { success: true, message: 'Todo completed and children promoted' };
  });

  // Delete todo
  server.delete<{ Params: { id: string } }>('/api/todos/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      // Trigger real-time Google Calendar sync BEFORE deleting
      if (calendarSyncService) {
        calendarSyncService.deleteSingleTodo(id).catch(err => {
          console.error('Real-time sync error on delete:', err);
        });
      }

      queries.deleteTodo(id);
      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Bulk update timeline order
  server.post<{ Body: { updates: Array<{ id: number; timeline_order: number | null }> } }>('/api/todos/bulk-update-timeline-order', async (request, reply) => {
    try {
      const { updates } = request.body;
      queries.bulkUpdateTimelineOrder(updates);
      reply.code(200).send({ success: true, message: 'Timeline order updated successfully' });
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // ===== TASK DEPENDENCIES ENDPOINTS =====

  // Get dependencies for a task (tasks this task depends on)
  server.get<{ Params: { id: string } }>('/api/todos/:id/dependencies', async (request) => {
    const id = parseInt(request.params.id);
    return queries.getDependencies(id);
  });

  // Get dependents for a task (tasks that depend on this task)
  server.get<{ Params: { id: string } }>('/api/todos/:id/dependents', async (request) => {
    const id = parseInt(request.params.id);
    return queries.getDependents(id);
  });

  // Check if a task has incomplete dependencies
  server.get<{ Params: { id: string } }>('/api/todos/:id/has-incomplete-dependencies', async (request) => {
    const id = parseInt(request.params.id);
    return { hasIncompleteDependencies: queries.hasIncompleteDependencies(id) };
  });

  // Add a dependency
  server.post<{ Body: { task_id: number; depends_on_task_id: number; dependency_type?: 'blocks' | 'required_for' | 'related' } }>('/api/dependencies', async (request, reply) => {
    try {
      const { task_id, depends_on_task_id, dependency_type } = request.body;
      queries.addDependency(task_id, depends_on_task_id, dependency_type);
      reply.code(201).send({ success: true, message: 'Dependency added' });
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Remove a dependency by ID
  server.delete<{ Params: { id: string } }>('/api/dependencies/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.removeDependency(id);
      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Remove a specific dependency relationship
  server.delete<{ Params: { taskId: string; dependsOnTaskId: string } }>('/api/dependencies/:taskId/:dependsOnTaskId', async (request, reply) => {
    const taskId = parseInt(request.params.taskId);
    const dependsOnTaskId = parseInt(request.params.dependsOnTaskId);

    try {
      queries.removeDependencyByTasks(taskId, dependsOnTaskId);
      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // ===== CATEGORY ENDPOINTS =====

  // Get all categories
  server.get('/api/categories', async () => {
    return queries.getAllCategories();
  });

  // Create category
  server.post<{ Body: queries.Category }>('/api/categories', async (request, reply) => {
    try {
      const id = queries.createCategory(request.body);
      const categories = queries.getAllCategories();
      const category = categories.find(c => c.id === id);
      reply.code(201).send(category);
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Update category
  server.put<{ Params: { id: string }; Body: Partial<queries.Category> }>('/api/categories/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.updateCategory(id, request.body);
      const categories = queries.getAllCategories();
      const category = categories.find(c => c.id === id);
      return category;
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Delete category
  server.delete<{ Params: { id: string } }>('/api/categories/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.deleteCategory(id);
      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // ===== NOTIFICATION RULES ENDPOINTS =====

  // Get all notification rules
  server.get('/api/notification-rules', async () => {
    return queries.getNotificationRules();
  });

  // Get notification rules by category
  server.get<{ Params: { categoryId: string } }>('/api/notification-rules/category/:categoryId', async (request) => {
    const categoryId = parseInt(request.params.categoryId);
    return queries.getNotificationRulesByCategory(categoryId);
  });

  // Create notification rule
  server.post<{ Body: queries.NotificationRule }>('/api/notification-rules', async (request, reply) => {
    try {
      const id = queries.createNotificationRule(request.body);
      reply.code(201).send({ id, ...request.body });
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // ===== SCHEDULED NOTIFICATIONS ENDPOINTS =====

  // Get upcoming scheduled notifications (not yet sent)
  server.get('/api/notifications/upcoming', async () => {
    return queries.getUpcomingNotifications();
  });

  // Get notification history (already sent)
  server.get('/api/notifications/history', async () => {
    return queries.getNotificationHistory();
  });

  // Process all existing todos to create notifications
  server.post('/api/notifications/process-all', async (request, reply) => {
    try {
      const result = queries.processAllTodosForNotifications();
      reply.code(200).send(result);
    } catch (error: any) {
      reply.code(500).send({ error: error.message });
    }
  });

  // ===== SETTINGS ENDPOINTS =====

  // Get setting
  server.get<{ Params: { key: string } }>('/api/settings/:key', async (request, reply) => {
    const value = queries.getSetting(request.params.key);

    if (value === null) {
      reply.code(404).send({ error: 'Setting not found' });
      return;
    }

    return { key: request.params.key, value };
  });

  // Set setting
  server.put<{ Params: { key: string }; Body: { value: string } }>('/api/settings/:key', async (request) => {
    queries.setSetting(request.params.key, request.body.value);
    return { key: request.params.key, value: request.body.value };
  });

  // Delete setting
  server.delete<{ Params: { key: string } }>('/api/settings/:key', async (request, reply) => {
    queries.deleteSetting(request.params.key);
    reply.code(204).send();
  });

  // ===== TODAY'S PLATE ENDPOINTS =====

  // Get all todos on today's plate
  server.get('/api/todos/plate', async () => {
    return queries.getPlatedTodos();
  });

  // Get plate count
  server.get('/api/todos/plate/count', async () => {
    const count = queries.getPlateCount();
    return { count };
  });

  // Add todo to plate
  server.post<{ Params: { id: string }; Body: { order?: number } }>('/api/todos/:id/plate', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.addToPlate(id, request.body.order);
      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Remove todo from plate
  server.delete<{ Params: { id: string } }>('/api/todos/:id/plate', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.removeFromPlate(id);
      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Reorder todo on plate
  server.patch<{ Params: { id: string }; Body: { order: number } }>('/api/todos/:id/plate/order', async (request, reply) => {
    const id = parseInt(request.params.id);
    const { order } = request.body;

    try {
      queries.reorderPlate(id, order);
      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Clear all todos from plate
  server.post('/api/todos/plate/clear', async (request, reply) => {
    try {
      queries.clearPlate();
      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // ===== VISION ENDPOINTS =====

  // Get all visions
  server.get('/api/visions', async () => {
    return queries.getAllVisions();
  });

  // Get active visions
  server.get('/api/visions/active', async () => {
    return queries.getActiveVisions();
  });

  // Get single vision
  server.get<{ Params: { id: string } }>('/api/visions/:id', async (request, reply) => {
    const id = parseInt(request.params.id);
    const vision = queries.getVisionById(id);

    if (!vision) {
      reply.code(404).send({ error: 'Vision not found' });
      return;
    }

    return vision;
  });

  // Create vision
  server.post<{ Body: queries.Vision }>('/api/visions', async (request, reply) => {
    try {
      const id = queries.createVision(request.body);
      const vision = queries.getVisionById(id);
      reply.code(201).send(vision);
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Update vision
  server.put<{ Params: { id: string }; Body: Partial<queries.Vision> }>('/api/visions/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.updateVision(id, request.body);
      const vision = queries.getVisionById(id);
      return vision;
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Delete vision
  server.delete<{ Params: { id: string } }>('/api/visions/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.deleteVision(id);
      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // ===== ANNUAL GOAL ENDPOINTS =====

  // Get all annual goals
  server.get('/api/annual-goals', async () => {
    return queries.getAllAnnualGoals();
  });

  // Get annual goals by vision
  server.get<{ Params: { visionId: string } }>('/api/annual-goals/vision/:visionId', async (request) => {
    const visionId = parseInt(request.params.visionId);
    return queries.getAnnualGoalsByVision(visionId);
  });

  // Get annual goals by year
  server.get<{ Params: { year: string } }>('/api/annual-goals/year/:year', async (request) => {
    const year = parseInt(request.params.year);
    return queries.getAnnualGoalsByYear(year);
  });

  // Get single annual goal
  server.get<{ Params: { id: string } }>('/api/annual-goals/:id', async (request, reply) => {
    const id = parseInt(request.params.id);
    const goal = queries.getAnnualGoalById(id);

    if (!goal) {
      reply.code(404).send({ error: 'Annual goal not found' });
      return;
    }

    return goal;
  });

  // Create annual goal
  server.post<{ Body: queries.AnnualGoal }>('/api/annual-goals', async (request, reply) => {
    try {
      const id = queries.createAnnualGoal(request.body);
      const goal = queries.getAnnualGoalById(id);
      reply.code(201).send(goal);
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Update annual goal
  server.put<{ Params: { id: string }; Body: Partial<queries.AnnualGoal> }>('/api/annual-goals/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.updateAnnualGoal(id, request.body);
      const goal = queries.getAnnualGoalById(id);
      return goal;
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Delete annual goal
  server.delete<{ Params: { id: string } }>('/api/annual-goals/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.deleteAnnualGoal(id);
      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // ===== QUARTERLY OKR ENDPOINTS =====

  // Get all OKRs
  server.get('/api/okrs', async () => {
    return queries.getAllQuarterlyOKRs();
  });

  // Get OKRs by annual goal
  server.get<{ Params: { goalId: string } }>('/api/okrs/goal/:goalId', async (request) => {
    const goalId = parseInt(request.params.goalId);
    return queries.getQuarterlyOKRsByGoal(goalId);
  });

  // Get OKRs by period
  server.get<{ Querystring: { year: string; quarter: string } }>('/api/okrs/period', async (request) => {
    const { year, quarter } = request.query;
    return queries.getQuarterlyOKRsByPeriod(parseInt(year), parseInt(quarter));
  });

  // Get single OKR
  server.get<{ Params: { id: string } }>('/api/okrs/:id', async (request, reply) => {
    const id = parseInt(request.params.id);
    const okr = queries.getQuarterlyOKRById(id);

    if (!okr) {
      reply.code(404).send({ error: 'OKR not found' });
      return;
    }

    return okr;
  });

  // Create OKR
  server.post<{ Body: queries.QuarterlyOKR }>('/api/okrs', async (request, reply) => {
    try {
      const id = queries.createQuarterlyOKR(request.body);
      const okr = queries.getQuarterlyOKRById(id);
      reply.code(201).send(okr);
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Update OKR
  server.put<{ Params: { id: string }; Body: Partial<queries.QuarterlyOKR> }>('/api/okrs/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.updateQuarterlyOKR(id, request.body);
      const okr = queries.getQuarterlyOKRById(id);
      return okr;
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Delete OKR
  server.delete<{ Params: { id: string } }>('/api/okrs/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.deleteQuarterlyOKR(id);
      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // ===== KEY RESULT ENDPOINTS =====

  // Get key results by OKR
  server.get<{ Params: { okrId: string } }>('/api/key-results/okr/:okrId', async (request) => {
    const okrId = parseInt(request.params.okrId);
    return queries.getKeyResultsByOKR(okrId);
  });

  // Get single key result
  server.get<{ Params: { id: string } }>('/api/key-results/:id', async (request, reply) => {
    const id = parseInt(request.params.id);
    const keyResult = queries.getKeyResultById(id);

    if (!keyResult) {
      reply.code(404).send({ error: 'Key result not found' });
      return;
    }

    return keyResult;
  });

  // Create key result
  server.post<{ Body: queries.KeyResult }>('/api/key-results', async (request, reply) => {
    try {
      const id = queries.createKeyResult(request.body);
      const keyResult = queries.getKeyResultById(id);
      reply.code(201).send(keyResult);
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Update key result
  server.put<{ Params: { id: string }; Body: Partial<queries.KeyResult> }>('/api/key-results/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.updateKeyResult(id, request.body);
      const keyResult = queries.getKeyResultById(id);
      return keyResult;
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Delete key result
  server.delete<{ Params: { id: string } }>('/api/key-results/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.deleteKeyResult(id);
      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // ===== GOAL LINK ENDPOINTS =====

  // Get goal links by todo
  server.get<{ Params: { todoId: string } }>('/api/goal-links/todo/:todoId', async (request) => {
    const todoId = parseInt(request.params.todoId);
    return queries.getGoalLinksByTodo(todoId);
  });

  // Get todos by vision
  server.get<{ Params: { visionId: string } }>('/api/visions/:visionId/todos', async (request) => {
    const visionId = parseInt(request.params.visionId);
    return queries.getTodosByVision(visionId);
  });

  // Get todos by annual goal
  server.get<{ Params: { goalId: string } }>('/api/annual-goals/:goalId/todos', async (request) => {
    const goalId = parseInt(request.params.goalId);
    return queries.getTodosByAnnualGoal(goalId);
  });

  // Get todos by OKR
  server.get<{ Params: { okrId: string } }>('/api/okrs/:okrId/todos', async (request) => {
    const okrId = parseInt(request.params.okrId);
    return queries.getTodosByOKR(okrId);
  });

  // Create goal link
  server.post<{ Body: queries.GoalLink }>('/api/goal-links', async (request, reply) => {
    try {
      const id = queries.createGoalLink(request.body);
      reply.code(201).send({ id, ...request.body });
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Delete goal link
  server.delete<{ Params: { id: string } }>('/api/goal-links/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.deleteGoalLink(id);
      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // ===== METRIC ENDPOINTS =====

  // Get all metrics
  server.get('/api/metrics', async () => {
    return queries.getAllMetrics();
  });

  // Get active metrics
  server.get('/api/metrics/active', async () => {
    return queries.getActiveMetrics();
  });

  // Get metrics by category
  server.get<{ Params: { category: string } }>('/api/metrics/category/:category', async (request) => {
    return queries.getMetricsByCategory(request.params.category);
  });

  // Get single metric
  server.get<{ Params: { id: string } }>('/api/metrics/:id', async (request, reply) => {
    const id = parseInt(request.params.id);
    const metric = queries.getMetricById(id);

    if (!metric) {
      reply.code(404).send({ error: 'Metric not found' });
      return;
    }

    return metric;
  });

  // Create metric
  server.post<{ Body: queries.Metric }>('/api/metrics', async (request, reply) => {
    try {
      const id = queries.createMetric(request.body);
      const metric = queries.getMetricById(id);
      reply.code(201).send(metric);
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Update metric
  server.put<{ Params: { id: string }; Body: Partial<queries.Metric> }>('/api/metrics/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.updateMetric(id, request.body);
      const metric = queries.getMetricById(id);
      return metric;
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Delete metric
  server.delete<{ Params: { id: string } }>('/api/metrics/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.deleteMetric(id);
      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // ===== METRIC DATA POINT ENDPOINTS =====

  // Get data points for a metric
  server.get<{ Params: { metricId: string }; Querystring: { limit?: string } }>('/api/metric-data-points/metric/:metricId', async (request) => {
    const metricId = parseInt(request.params.metricId);
    const limit = request.query.limit ? parseInt(request.query.limit) : undefined;
    return queries.getMetricDataPoints(metricId, limit);
  });

  // Get data points by date range
  server.get<{ Params: { metricId: string }; Querystring: { start: string; end: string } }>('/api/metric-data-points/metric/:metricId/range', async (request) => {
    const metricId = parseInt(request.params.metricId);
    const { start, end } = request.query;
    return queries.getMetricDataPointsByDateRange(metricId, start, end);
  });

  // Get latest value for a metric
  server.get<{ Params: { metricId: string } }>('/api/metric-data-points/metric/:metricId/latest', async (request, reply) => {
    const metricId = parseInt(request.params.metricId);
    const dataPoint = queries.getLatestMetricValue(metricId);

    if (!dataPoint) {
      reply.code(404).send({ error: 'No data points found for this metric' });
      return;
    }

    return dataPoint;
  });

  // Create data point
  server.post<{ Body: queries.MetricDataPoint }>('/api/metric-data-points', async (request, reply) => {
    try {
      const id = queries.createMetricDataPoint(request.body);
      reply.code(201).send({ id, ...request.body });
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Update data point
  server.put<{ Params: { id: string }; Body: Partial<queries.MetricDataPoint> }>('/api/metric-data-points/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.updateMetricDataPoint(id, request.body);
      reply.code(200).send({ id, ...request.body });
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Delete data point
  server.delete<{ Params: { id: string } }>('/api/metric-data-points/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.deleteMetricDataPoint(id);
      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // ===== METRIC GOAL ENDPOINTS =====

  // Get metric goals by metric
  server.get<{ Params: { metricId: string } }>('/api/metric-goals/metric/:metricId', async (request) => {
    const metricId = parseInt(request.params.metricId);
    return queries.getMetricGoalsByMetric(metricId);
  });

  // Get active metric goals
  server.get('/api/metric-goals/active', async () => {
    return queries.getActiveMetricGoals();
  });

  // Create metric goal
  server.post<{ Body: queries.MetricGoal }>('/api/metric-goals', async (request, reply) => {
    try {
      const id = queries.createMetricGoal(request.body);
      reply.code(201).send({ id, ...request.body });
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Update metric goal
  server.put<{ Params: { id: string }; Body: Partial<queries.MetricGoal> }>('/api/metric-goals/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.updateMetricGoal(id, request.body);
      reply.code(200).send({ id, ...request.body });
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Delete metric goal
  server.delete<{ Params: { id: string } }>('/api/metric-goals/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.deleteMetricGoal(id);
      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // ===== DATA MANAGEMENT ENDPOINTS =====

  // Clear all metric data (data points and goals)
  server.post('/api/admin/clear-metric-data', async (request, reply) => {
    try {
      queries.clearMetricData();
      reply.send({ message: 'All metric data cleared successfully' });
    } catch (error: any) {
      reply.code(500).send({ error: error.message });
    }
  });

  // Clear all todo data
  server.post('/api/admin/clear-todo-data', async (request, reply) => {
    try {
      queries.clearTodoData();
      reply.send({ message: 'All todo data cleared successfully' });
    } catch (error: any) {
      reply.code(500).send({ error: error.message });
    }
  });

  // ===== NOTES ENDPOINTS =====

  // Get folder tree with all notes
  server.get('/api/notes/tree', async () => {
    try {
      return notes.getFolderTree();
    } catch (error: any) {
      throw new Error(error.message);
    }
  });

  // Get notes for autocomplete (MUST come before wildcard route)
  server.get<{ Querystring: { query?: string } }>('/api/notes/search', async (request) => {
    const { query } = request.query;
    const allNotes = notes.getAllNotes();

    if (query) {
      return allNotes
        .filter(note =>
          note.title.toLowerCase().includes(query.toLowerCase()) ||
          note.id.toLowerCase().includes(query.toLowerCase())
        )
        .slice(0, 20);
    }

    return allNotes.slice(0, 20);
  });

  // Upload image for note (MUST come before wildcard route)
  server.post<{ Body: { base64Data: string; extension: string } }>('/api/notes/images', async (request, reply) => {
    try {
      const { base64Data, extension } = request.body;
      const result = notes.saveImage(base64Data, extension);
      reply.code(201).send(result);
    } catch (error: any) {
      console.error('Save image error:', error.message);
      reply.code(400).send({ error: error.message });
    }
  });

  // Serve image by filename (MUST come before wildcard route)
  server.get<{ Params: { filename: string } }>('/api/notes/images/:filename', async (request, reply) => {
    try {
      const { filename } = request.params;
      const { buffer, mimeType } = notes.getImage(filename);

      reply
        .header('Content-Type', mimeType)
        .header('Cache-Control', 'public, max-age=31536000') // Cache for 1 year
        .header('Cross-Origin-Resource-Policy', 'cross-origin')
        .header('X-Content-Type-Options', 'nosniff')
        .send(buffer);
    } catch (error: any) {
      console.error('Get image error:', error.message);
      reply.code(404).send({ error: error.message });
    }
  });

  // Get all notes (flat list)
  server.get('/api/notes', async () => {
    try {
      return notes.getAllNotes();
    } catch (error: any) {
      throw new Error(error.message);
    }
  });

  // Get single note by ID (wildcard route - MUST come after specific routes)
  server.get<{ Params: { '*': string } }>('/api/notes/*', async (request, reply) => {
    try {
      const id = decodeURIComponent(request.params['*']);
      const note = notes.getNoteById(id);
      if (!note) {
        reply.code(404).send({ error: 'Note not found' });
        return;
      }
      return note;
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Create new note
  server.post<{ Body: { folderPath: string; title: string; content?: string } }>('/api/notes', async (request, reply) => {
    try {
      const { folderPath, title, content } = request.body;
      const note = notes.createNote(folderPath, title, content);
      reply.code(201).send(note);
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Update note
  server.put<{ Params: { '*': string }; Body: { content: string } }>('/api/notes/*', async (request, reply) => {
    try {
      const id = decodeURIComponent(request.params['*']);
      console.log('Update note - ID:', id, 'Content length:', request.body.content?.length);

      if (!request.body.content) {
        reply.code(400).send({ error: 'Content is required' });
        return;
      }

      const note = notes.updateNote(id, request.body.content);
      return note;
    } catch (error: any) {
      console.error('Update note error:', error.message);
      reply.code(400).send({ error: error.message });
    }
  });

  // Delete note
  server.delete<{ Params: { '*': string } }>('/api/notes/*', async (request, reply) => {
    try {
      const id = decodeURIComponent(request.params['*']);
      console.log('Delete note - ID:', id);
      notes.deleteNote(id);
      reply.code(204).send();
    } catch (error: any) {
      console.error('Delete note error:', error.message);
      reply.code(400).send({ error: error.message });
    }
  });

  // Create folder
  server.post<{ Body: { parentPath: string; name: string } }>('/api/notes/folders', async (request, reply) => {
    try {
      const folder = notes.createFolder(request.body.parentPath, request.body.name);
      reply.code(201).send(folder);
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Delete folder
  server.delete<{ Params: { '*': string } }>('/api/notes/folders/*', async (request, reply) => {
    try {
      const id = decodeURIComponent(request.params['*']);
      console.log('Delete folder - ID:', id);
      notes.deleteFolder(id);
      reply.code(204).send();
    } catch (error: any) {
      console.error('Delete folder error:', error.message);
      reply.code(400).send({ error: error.message });
    }
  });

  // Rename folder
  server.patch<{ Params: { '*': string }; Body: { name: string } }>('/api/notes/folders/rename/*', async (request, reply) => {
    try {
      const id = decodeURIComponent(request.params['*']);
      console.log('Rename folder - ID:', id, 'New name:', request.body.name);
      const folder = notes.renameFolder(id, request.body.name);
      return folder;
    } catch (error: any) {
      console.error('Rename folder error:', error.message);
      reply.code(400).send({ error: error.message });
    }
  });

  // Rename note
  server.patch<{ Params: { '*': string }; Body: { title: string } }>('/api/notes/rename/*', async (request, reply) => {
    try {
      const id = decodeURIComponent(request.params['*']);
      console.log('Rename note - ID:', id, 'New title:', request.body.title);
      const note = notes.renameNote(id, request.body.title);
      return note;
    } catch (error: any) {
      console.error('Rename note error:', error.message);
      reply.code(400).send({ error: error.message });
    }
  });

  // Move note to different folder
  server.patch<{ Params: { '*': string }; Body: { folderPath: string } }>('/api/notes/move/*', async (request, reply) => {
    try {
      const id = decodeURIComponent(request.params['*']);
      const note = notes.moveNote(id, request.body.folderPath);
      return note;
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // ===== CROSS-REFERENCE ENDPOINTS =====

  // Get todos for autocomplete
  server.get<{ Querystring: { query?: string } }>('/api/todos/search', async (request) => {
    const { query } = request.query;
    const db = getDatabase();
    let todos;

    if (query) {
      const stmt = db.prepare(`
        SELECT id, title, status
        FROM todos
        WHERE title LIKE ?
        ORDER BY title
        LIMIT 20
      `);
      todos = stmt.all(`%${query}%`);
    } else {
      const stmt = db.prepare(`
        SELECT id, title, status
        FROM todos
        ORDER BY title
        LIMIT 20
      `);
      todos = stmt.all();
    }

    return todos;
  });

  // Create cross-reference
  server.post<{ Body: { sourceType: string; sourceId: string; targetType: string; targetId: string } }>('/api/cross-references', async (request, reply) => {
    try {
      const { sourceType, sourceId, targetType, targetId } = request.body;

      if (!['note', 'todo'].includes(sourceType) || !['note', 'todo'].includes(targetType)) {
        reply.code(400).send({ error: 'Invalid source or target type' });
        return;
      }

      const db = getDatabase();

      // Insert cross-reference (bidirectional)
      const stmt = db.prepare(`
        INSERT OR IGNORE INTO cross_references
        (source_type, source_id, target_type, target_id)
        VALUES (?, ?, ?, ?)
      `);

      stmt.run(sourceType, sourceId, targetType, targetId);
      stmt.run(targetType, targetId, sourceType, sourceId);

      reply.code(201).send({ success: true });
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Get references for an item
  server.get<{ Params: { type: string; id: string } }>('/api/cross-references/:type/:id*', async (request, reply) => {
    try {
      const { type } = request.params;
      const id = request.params['id*'] || request.params.id;

      if (!['note', 'todo'].includes(type)) {
        reply.code(400).send({ error: 'Invalid type' });
        return;
      }

      const db = getDatabase();

      const stmt = db.prepare(`
        SELECT target_type, target_id, created_at
        FROM cross_references
        WHERE source_type = ? AND source_id = ?
      `);

      const references = stmt.all(type, id);
      return references;
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Delete cross-reference
  server.delete<{ Body: { sourceType: string; sourceId: string; targetType: string; targetId: string } }>('/api/cross-references', async (request, reply) => {
    try {
      const { sourceType, sourceId, targetType, targetId } = request.body;

      if (!['note', 'todo'].includes(sourceType) || !['note', 'todo'].includes(targetType)) {
        reply.code(400).send({ error: 'Invalid source or target type' });
        return;
      }

      const db = getDatabase();

      const stmt = db.prepare(`
        DELETE FROM cross_references
        WHERE (source_type = ? AND source_id = ? AND target_type = ? AND target_id = ?)
           OR (source_type = ? AND source_id = ? AND target_type = ? AND target_id = ?)
      `);

      stmt.run(
        sourceType, sourceId, targetType, targetId,
        targetType, targetId, sourceType, sourceId
      );

      reply.code(204).send();
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // ===== GOOGLE CALENDAR INTEGRATION ENDPOINTS =====

  // Trigger manual sync
  server.post('/api/google/sync', async (reply) => {
    try {
      if (!calendarSyncService) {
        return reply.code(503).send({ error: 'Calendar sync service not initialized' });
      }

      const result = await calendarSyncService.performSync('manual');
      return result;
    } catch (error: any) {
      return reply.code(500).send({ error: error.message });
    }
  });

  // Clean up all Google Calendar events and Tasks
  server.post('/api/google/cleanup', async (reply) => {
    try {
      if (!calendarSyncService) {
        return reply.code(503).send({ error: 'Calendar sync service not initialized' });
      }

      const result = await calendarSyncService.cleanupGoogleItems();
      return result;
    } catch (error: any) {
      return reply.code(500).send({ error: error.message });
    }
  });

  // Get sync status
  server.get('/api/google/sync/status', async (reply) => {
    try {
      if (!calendarSyncService) {
        return { enabled: false, lastSync: null, nextSync: null };
      }

      const status = calendarSyncService.getSyncStatus();

      // Get latest sync log
      const db = getDatabase();
      const stmt = db.prepare(`
        SELECT * FROM calendar_sync_log
        ORDER BY started_at DESC
        LIMIT 1
      `);
      const lastLog = stmt.get() as any;

      return {
        ...status,
        lastLog: lastLog ? {
          syncType: lastLog.sync_type,
          startedAt: lastLog.started_at,
          completedAt: lastLog.completed_at,
          todosSynced: lastLog.todos_synced,
          calendarEventsSynced: lastLog.calendar_events_synced,
          tasksSynced: lastLog.tasks_synced,
          status: lastLog.status,
          errors: lastLog.errors
        } : null
      };
    } catch (error: any) {
      return reply.code(500).send({ error: error.message });
    }
  });

  // List available Google Calendars
  server.get('/api/google/calendars', async (reply) => {
    try {
      if (!googleAuthService) {
        return reply.code(503).send({ error: 'Google auth service not initialized' });
      }

      const isAuth = await googleAuthService.isAuthenticated();
      if (!isAuth) {
        return reply.code(401).send({ error: 'Not authenticated with Google' });
      }

      const auth = await googleAuthService.getAuthenticatedClient();
      const calendarClient = new GoogleCalendarClient(auth);
      const calendars = await calendarClient.listCalendars();

      return calendars;
    } catch (error: any) {
      return reply.code(500).send({ error: error.message });
    }
  });

  // List available Google Task Lists
  server.get('/api/google/tasklists', async (reply) => {
    try {
      if (!googleAuthService) {
        return reply.code(503).send({ error: 'Google auth service not initialized' });
      }

      const isAuth = await googleAuthService.isAuthenticated();
      if (!isAuth) {
        return reply.code(401).send({ error: 'Not authenticated with Google' });
      }

      const auth = await googleAuthService.getAuthenticatedClient();
      const tasksClient = new GoogleTasksClient(auth);
      const taskLists = await tasksClient.listTaskLists();

      return taskLists;
    } catch (error: any) {
      return reply.code(500).send({ error: error.message });
    }
  });

  // Update Google sync settings
  server.put<{ Body: { [key: string]: string } }>('/api/google/settings', async (request, reply) => {
    try {
      const db = getDatabase();
      const settings = request.body;

      for (const [key, value] of Object.entries(settings)) {
        // Validate setting keys
        if (key.startsWith('google_')) {
          const stmt = db.prepare(`
            INSERT OR REPLACE INTO settings (key, value, updated_at)
            VALUES (?, ?, datetime('now'))
          `);
          stmt.run(key, String(value));
        }
      }

      // If sync was enabled/disabled, restart the sync service
      if ('google_sync_enabled' in settings && calendarSyncService) {
        if (settings.google_sync_enabled === 'true') {
          await calendarSyncService.start();
        } else {
          calendarSyncService.stop();
        }
      }

      return { success: true };
    } catch (error: any) {
      return reply.code(500).send({ error: error.message });
    }
  });

  // Get Google sync settings
  server.get('/api/google/settings', async () => {
    try {
      const db = getDatabase();
      const stmt = db.prepare(`
        SELECT key, value FROM settings
        WHERE key LIKE 'google_%'
      `);
      const rows = stmt.all() as { key: string; value: string }[];

      const settings: { [key: string]: string } = {};
      for (const row of rows) {
        settings[row.key] = row.value;
      }

      return settings;
    } catch (error: any) {
      return { error: error.message };
    }
  });

  // Get sync mappings
  server.get('/api/google/sync-mappings', async () => {
    try {
      const db = getDatabase();
      const stmt = db.prepare(`
        SELECT todo_id, google_calendar_event_id, google_tasks_task_id, last_synced_at
        FROM calendar_sync_mappings
        WHERE sync_enabled = 1
      `);
      const mappings = stmt.all();
      return mappings;
    } catch (error: any) {
      return { error: error.message };
    }
  });

  // ===== HOTKEY SETTINGS ENDPOINTS =====

  // Get all hotkey settings
  server.get('/api/hotkeys', async () => {
    try {
      const db = getDatabase();
      const stmt = db.prepare('SELECT * FROM hotkey_settings ORDER BY id');
      const hotkeys = stmt.all();
      return hotkeys;
    } catch (error: any) {
      return { error: error.message };
    }
  });

  // Update a hotkey setting
  server.put('/api/hotkeys/:id', async (request) => {
    try {
      const { id } = request.params as { id: string };
      const { hotkey, enabled } = request.body as { hotkey?: string; enabled?: boolean };

      const db = getDatabase();

      // Build update query dynamically based on provided fields
      const updates: string[] = [];
      const values: any[] = [];

      if (hotkey !== undefined) {
        updates.push('hotkey = ?');
        values.push(hotkey);
      }
      if (enabled !== undefined) {
        updates.push('enabled = ?');
        values.push(enabled ? 1 : 0);
      }

      if (updates.length === 0) {
        return { error: 'No fields to update' };
      }

      updates.push('updated_at = CURRENT_TIMESTAMP');
      values.push(id);

      const stmt = db.prepare(`
        UPDATE hotkey_settings
        SET ${updates.join(', ')}
        WHERE id = ?
      `);

      stmt.run(...values);

      // Return updated hotkey
      const getStmt = db.prepare('SELECT * FROM hotkey_settings WHERE id = ?');
      const updated = getStmt.get(id);

      return updated;
    } catch (error: any) {
      return { error: error.message };
    }
  });

  // Reset hotkeys to defaults
  server.post('/api/hotkeys/reset', async () => {
    try {
      const db = getDatabase();

      // Delete all existing hotkeys
      db.prepare('DELETE FROM hotkey_settings').run();

      // Re-insert defaults
      const defaultHotkeys = [
        ['navigate_main', 'mod+1', 'Navigate to Main view', 1],
        ['navigate_plate', 'mod+2', 'Navigate to Today\'s Plate', 1],
        ['navigate_calendar', 'mod+3', 'Navigate to Calendar', 1],
        ['navigate_timeline', 'mod+4', 'Navigate to Timeline', 1],
        ['navigate_metrics', 'mod+5', 'Navigate to Metrics', 1],
        ['navigate_notes', 'mod+6', 'Navigate to Notes', 1],
        ['navigate_completed', 'mod+7', 'Navigate to Completed', 1],
        ['navigate_archived', 'mod+8', 'Navigate to Archived', 1],
        ['navigate_settings', 'mod+9', 'Navigate to Settings', 1],
        ['open_command_palette', 'mod+k', 'Open command palette', 1],
        ['new_todo', 'mod+n', 'Create new todo', 1],
        ['focus_search', 'mod+f', 'Focus search input', 1]
      ];

      const insertStmt = db.prepare(`
        INSERT INTO hotkey_settings (action, hotkey, description, enabled)
        VALUES (?, ?, ?, ?)
      `);

      for (const [action, hotkey, description, enabled] of defaultHotkeys) {
        insertStmt.run(action, hotkey, description, enabled);
      }

      // Return all hotkeys
      const stmt = db.prepare('SELECT * FROM hotkey_settings ORDER BY id');
      const hotkeys = stmt.all();
      return hotkeys;
    } catch (error: any) {
      return { error: error.message };
    }
  });

  // Start server
  try {
    await server.listen({ port, host: '127.0.0.1' });
    console.log(`REST API server listening on http://127.0.0.1:${port}`);

    // Initialize notification service with queue-based system
    notificationService = new NotificationService();
    notificationService.start();

    // Initialize Google Auth service
    const db = getDatabase();
    googleAuthService = new GoogleAuthService(db);

    // Initialize Calendar Sync service
    const logger = getLoggingService();
    calendarSyncService = new CalendarSyncService(db, googleAuthService, logger);
    await calendarSyncService.start();
  } catch (err) {
    console.error('Error starting API server:', err);
    throw err;
  }

  return server;
}

export async function stopApiServer(): Promise<void> {
  if (calendarSyncService) {
    calendarSyncService.stop();
    calendarSyncService = null;
  }
  if (notificationService) {
    notificationService.stop();
    notificationService = null;
  }
  if (server) {
    await server.close();
    server = null;
    console.log('REST API server stopped');
  }
}

export function getApiServer(): FastifyInstance | null {
  return server;
}
