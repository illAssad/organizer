import Fastify, { FastifyInstance } from 'fastify';
import * as queries from '../database/queries.js';

let server: FastifyInstance | null = null;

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
    reply.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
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
      return todo;
    } catch (error: any) {
      reply.code(400).send({ error: error.message });
    }
  });

  // Complete todo (special endpoint that triggers child promotion)
  server.post<{ Params: { id: string } }>('/api/todos/:id/complete', async (request) => {
    const id = parseInt(request.params.id);
    queries.completeTodo(id);
    return { success: true, message: 'Todo completed and children promoted' };
  });

  // Delete todo
  server.delete<{ Params: { id: string } }>('/api/todos/:id', async (request, reply) => {
    const id = parseInt(request.params.id);

    try {
      queries.deleteTodo(id);
      reply.code(204).send();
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

  // Start server
  try {
    await server.listen({ port, host: '127.0.0.1' });
    console.log(`REST API server listening on http://127.0.0.1:${port}`);
  } catch (err) {
    console.error('Error starting API server:', err);
    throw err;
  }

  return server;
}

export async function stopApiServer(): Promise<void> {
  if (server) {
    await server.close();
    server = null;
    console.log('REST API server stopped');
  }
}

export function getApiServer(): FastifyInstance | null {
  return server;
}
