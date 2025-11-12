import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  Layout,
  Button,
  Select,
  Space,
  Typography,
  message,
  Spin,
  Row,
  Col,
  Switch,
  Input
} from 'antd';
import { DndContext, DragEndEvent, DragStartEvent, DragOverlay, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import {
  PlusOutlined,
  AppstoreOutlined,
  UnorderedListOutlined,
  SearchOutlined,
  CloseCircleOutlined
} from '@ant-design/icons';
import { useNavigate, useLocation } from 'react-router-dom';
import Fuse from 'fuse.js';
import {
  useGetTodoTreeQuery,
  useGetCategoriesQuery,
  useCreateTodoMutation,
  useUpdateTodoMutation,
  useCompleteTodoMutation,
  useDeleteTodoMutation,
  useAddToPlateMutation,
  useRemoveFromPlateMutation,
  Todo
} from '../store/api';
import TaskDetailsModal from '../components/TaskDetailsModal';
import TodoCard from '../components/TodoCard';
import CompactTodoRow from '../components/CompactTodoRow';
import GroupHeader from '../components/GroupHeader';
import ChatFAB from '../components/ChatFAB';
import ChatPanel from '../components/ChatPanel';
import PlateWidget from '../components/PlateWidget';
import AppNavigation from '../components/AppNavigation';
import { sortTodosRecursive, SortOption } from '../utils/todoSorting';
import { groupTodos, GroupOption } from '../utils/todoGrouping';

const { Header, Content } = Layout;
const { Title } = Typography;
const { Option } = Select;

export default function Main() {
  const navigate = useNavigate();
  const location = useLocation();
  const { data: todos = [], isLoading: loading } = useGetTodoTreeQuery();
  const { data: categories = [] } = useGetCategoriesQuery();
  const [createTodo] = useCreateTodoMutation();
  const [updateTodo] = useUpdateTodoMutation();
  const [completeTodo] = useCompleteTodoMutation();
  const [deleteTodo] = useDeleteTodoMutation();
  const [addToPlate] = useAddToPlateMutation();
  const [removeFromPlate] = useRemoveFromPlateMutation();

  // Fetch sync mappings for Google Calendar sync status
  const [syncMappings, setSyncMappings] = useState<any[]>([]);
  useEffect(() => {
    const fetchSyncMappings = async () => {
      try {
        const response = await fetch('http://localhost:3456/api/google/sync-mappings');
        const data = await response.json();
        setSyncMappings(data);
      } catch (error) {
        console.error('Failed to fetch sync mappings:', error);
      }
    };

    // Fetch immediately
    fetchSyncMappings();

    // Also fetch after a short delay to catch any real-time syncs that just completed
    const timeoutId = setTimeout(fetchSyncMappings, 1000);

    return () => clearTimeout(timeoutId);
  }, [todos]); // Refetch when todos change

  // Create lookup set for synced todo IDs
  const syncedTodoIds = useMemo(() => {
    return new Set(syncMappings.map((m: any) => m.todo_id));
  }, [syncMappings]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8
      }
    })
  );
  const [isDetailsModalVisible, setIsDetailsModalVisible] = useState(false);
  const [selectedTodo, setSelectedTodo] = useState<Todo | null>(null);
  const [sortBy, setSortBy] = useState<SortOption>(() => {
    const defaultSort = localStorage.getItem('defaultSortBy');
    return (defaultSort as SortOption) || 'none';
  });
  const [groupBy, setGroupBy] = useState<GroupOption>(() => {
    const defaultGroup = localStorage.getItem('defaultGroupBy');
    return (defaultGroup as GroupOption) || 'none';
  });
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [isCompactView, setIsCompactView] = useState(() => {
    const saved = localStorage.getItem('compactView');
    return saved ? JSON.parse(saved) : false;
  });
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedTodoId, setHighlightedTodoId] = useState<number | null>(null);
  const todoRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const searchInputRef = useRef<any>(null);

  // Escape to clear search (Cmd+F is now handled by HotkeysContext)
  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      // Escape to clear search
      if (e.key === 'Escape' && searchQuery) {
        setSearchQuery('');
        searchInputRef.current?.blur();
      }
    };

    document.addEventListener('keydown', handleKeyPress);
    return () => document.removeEventListener('keydown', handleKeyPress);
  }, [searchQuery]);

  // Persist compact view preference
  useEffect(() => {
    localStorage.setItem('compactView', JSON.stringify(isCompactView));
  }, [isCompactView]);

  // Listen for todos-updated events from ChatPanel
  useEffect(() => {
    const handleTodosUpdated = () => {
      // Force refresh of todos list
      window.location.reload();
    };

    window.addEventListener('todos-updated', handleTodosUpdated);
    return () => window.removeEventListener('todos-updated', handleTodosUpdated);
  }, []);

  // Listen for new-todo-created events from ChatPanel
  useEffect(() => {
    const handleNewTodoCreated = (event: CustomEvent) => {
      const todoId = event.detail.todoId;
      if (todoId) {
        setHighlightedTodoId(todoId);
      }
    };

    window.addEventListener('new-todo-created', handleNewTodoCreated as EventListener);
    return () => window.removeEventListener('new-todo-created', handleNewTodoCreated as EventListener);
  }, []);

  // Listen for open-new-todo-modal events from hotkeys
  useEffect(() => {
    const handleOpenNewTodoModal = () => {
      handleCreateTodo();
    };

    window.addEventListener('open-new-todo-modal', handleOpenNewTodoModal);
    return () => window.removeEventListener('open-new-todo-modal', handleOpenNewTodoModal);
  }, []);

  // Scroll to highlighted todo and expand its group if needed
  useEffect(() => {
    if (highlightedTodoId && todoRefs.current.has(highlightedTodoId)) {
      const element = todoRefs.current.get(highlightedTodoId);
      if (element) {
        // Find which group this todo belongs to and expand it
        const groupElement = element.closest('.todo-group');
        if (groupElement) {
          const headerElement = groupElement.querySelector('.group-header');
          if (headerElement) {
            const groupName = headerElement.getAttribute('data-group-name');
            if (groupName && !expandedGroups.has(groupName)) {
              setExpandedGroups(prev => new Set([...prev, groupName]));
            }
          }
        }

        // Scroll into view after a small delay to ensure the group is expanded
        setTimeout(() => {
          element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 100);
      }
    }
  }, [highlightedTodoId, todos, expandedGroups]);

  // Handle navigation from command palette with todoId
  useEffect(() => {
    const state = location.state as { todoId?: number };
    if (state?.todoId) {
      // Flatten todos to find the one with matching ID
      const flattenTodos = (items: Todo[]): Todo[] => {
        const result: Todo[] = [];
        const flatten = (todos: Todo[]) => {
          todos.forEach(todo => {
            result.push(todo);
            if (todo.children && todo.children.length > 0) {
              flatten(todo.children);
            }
          });
        };
        flatten(items);
        return result;
      };

      const flatTodos = flattenTodos(todos);
      const todo = flatTodos.find(t => t.id === state.todoId);

      if (todo) {
        // Set highlighted to trigger scroll
        setHighlightedTodoId(todo.id!);

        // Open the modal after a delay to ensure scroll happens first
        setTimeout(() => {
          handleViewTodo(todo);
        }, 300);
      }

      // Clear the navigation state to prevent repeated triggers
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state, todos]);

  const handleCreateTodo = () => {
    // Create a new empty todo object for the modal
    const newTodo: Todo = {
      id: 0, // Temporary ID
      title: '',
      status: 'pending',
      priority: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    setSelectedTodo(newTodo);
    setIsDetailsModalVisible(true);
  };

  const handleViewTodo = (todo: Todo) => {
    setSelectedTodo(todo);
    setIsDetailsModalVisible(true);
  };

  const handleSaveTodo = async (id: number, updates: Partial<Todo>) => {
    try {
      if (id === 0) {
        // Creating new todo
        const result = await createTodo(updates).unwrap();
        message.success('Todo created successfully');
        // Highlight the newly created todo
        if (result && result.id) {
          setHighlightedTodoId(result.id);
        }
      } else {
        // Updating existing todo
        await updateTodo({ id, updates }).unwrap();
        message.success('Todo updated successfully');
      }
    } catch (error) {
      message.error('Failed to save todo');
      throw error;
    }
  };

  const handleCompleteTodo = async (todo: Todo) => {
    try {
      await completeTodo(todo.id!).unwrap();
      message.success('Todo completed! Children have been promoted.');
    } catch (error) {
      message.error('Failed to complete todo');
    }
  };

  const handleDeleteTodo = async (id: number) => {
    try {
      await deleteTodo(id).unwrap();
      message.success('Todo deleted successfully');
    } catch (error) {
      message.error('Failed to delete todo');
      throw error;
    }
  };

  const handleAddToPlate = async (todoId: number) => {
    try {
      await addToPlate({ todoId }).unwrap();
      message.success('Task added to Today\'s Plate');
    } catch (error) {
      message.error('Failed to add task to plate');
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(event.active.id as string);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    setActiveDragId(null);

    if (!over) return;

    const draggedData = active.data.current;

    // Check if dropped over the plate widget
    if (over.id === 'plate-widget-drop-zone') {
      if (draggedData && draggedData.type === 'todo') {
        await handleAddToPlate(draggedData.todoId);
      }
    }

    // Check if dropped over the trash zone
    if (over.id === 'plate-trash-zone') {
      if (draggedData && draggedData.type === 'plate-todo') {
        try {
          await removeFromPlate(draggedData.todoId).unwrap();
          message.success('Task removed from plate');
        } catch (error) {
          message.error('Failed to remove task');
        }
      }
    }
  };

  const toggleGroup = (groupName: string) => {
    const newExpanded = new Set(expandedGroups);
    if (newExpanded.has(groupName)) {
      newExpanded.delete(groupName);
    } else {
      newExpanded.add(groupName);
    }
    setExpandedGroups(newExpanded);
  };

  // Apply fuzzy search, sorting, and grouping
  const organizedTodos = useMemo(() => {
    let filteredTodos = todos;

    // Apply fuzzy search if query exists
    if (searchQuery.trim()) {
      const fuse = new Fuse(todos, {
        keys: [
          { name: 'title', weight: 2 },
          { name: 'description', weight: 1 },
        ],
        threshold: 0.4,
        includeScore: true,
      });

      const results = fuse.search(searchQuery);
      filteredTodos = results.map(result => result.item);
    }

    // Sort the todos
    const sorted = sortTodosRecursive(filteredTodos, sortBy);

    // Then, group them
    const groups = groupTodos(sorted, groupBy, categories);

    // Expand all groups by default when grouping changes
    if (groupBy !== 'none' && expandedGroups.size === 0) {
      setExpandedGroups(new Set(groups.map(g => g.name)));
    }

    return groups;
  }, [todos, sortBy, groupBy, categories, searchQuery]);

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <Layout
        className="app-layout"
        style={{
          marginRight: isChatOpen ? '450px' : '0',
          transition: 'margin-right 0.3s cubic-bezier(0.4, 0, 0.2, 1)'
        }}
      >
      <Header className="app-header">
        <AppNavigation />
      </Header>

      <Content className="app-content" style={{ paddingBottom: '100px' }}>
        {/* Today's Plate Widget */}
        <Row gutter={16} style={{ marginBottom: 16 }}>
          <Col span={24}>
            <PlateWidget />
          </Col>
        </Row>

        {/* Search Bar */}
        <Row gutter={16} style={{ marginBottom: 16 }} align="middle">
          <Col flex="auto">
            <Input
              ref={searchInputRef}
              placeholder="Search tasks by title or description..."
              prefix={<SearchOutlined />}
              suffix={
                searchQuery ? (
                  <CloseCircleOutlined
                    onClick={() => setSearchQuery('')}
                    style={{ cursor: 'pointer', color: '#999' }}
                  />
                ) : null
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              allowClear
            />
          </Col>
        </Row>

        {/* Toolbar: Add Button, Sort, Group, and View */}
        <Row gutter={16} style={{ marginBottom: 24 }} align="middle">
          <Col>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={handleCreateTodo}
            >
              Add New Todo
            </Button>
          </Col>
          <Col>
            <Space>
              <span style={{ fontWeight: 500 }}>Sort by:</span>
              <Select
                value={sortBy}
                onChange={setSortBy}
                style={{ width: 180 }}
              >
                <Option value="none">None</Option>
                <Option value="due_date">Due Date</Option>
                <Option value="priority">Priority</Option>
                <Option value="created_date">Created Date</Option>
                <Option value="title">Title (A-Z)</Option>
              </Select>
            </Space>
          </Col>
          <Col>
            <Space>
              <span style={{ fontWeight: 500 }}>Group by:</span>
              <Select
                value={groupBy}
                onChange={setGroupBy}
                style={{ width: 180 }}
              >
                <Option value="none">None</Option>
                <Option value="category">Category</Option>
                <Option value="status">Status</Option>
                <Option value="priority_level">Priority Level</Option>
                <Option value="due_date_range">Due Date Range</Option>
              </Select>
            </Space>
          </Col>
          <Col>
            <Space>
              <span style={{ fontWeight: 500 }}>View:</span>
              <Switch
                checkedChildren={<AppstoreOutlined />}
                unCheckedChildren={<UnorderedListOutlined />}
                checked={!isCompactView}
                onChange={(checked) => setIsCompactView(!checked)}
              />
              <span style={{ fontSize: 12, color: '#8c8c8c' }}>
                {isCompactView ? 'Compact' : 'Cards'}
              </span>
            </Space>
          </Col>
        </Row>

        {/* Todo List */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: '50px' }}>
            <Spin size="large" />
          </div>
        ) : (
          <div className="todo-list">
            {todos.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '50px', color: '#999' }}>
                <Title level={4}>No todos yet</Title>
                <p>Click "Add New Todo" to get started!</p>
              </div>
            ) : (
              <>
                {organizedTodos.map((group, groupIndex) => (
                  <div key={groupIndex} className="todo-group">
                    {/* Show group header only if grouping is active */}
                    {groupBy !== 'none' && (
                      <GroupHeader
                        name={group.name}
                        count={group.count}
                        isExpanded={expandedGroups.has(group.name)}
                        onToggle={() => toggleGroup(group.name)}
                        color={group.color}
                      />
                    )}

                    {/* Show todos if group is expanded (or grouping is off) */}
                    {(groupBy === 'none' || expandedGroups.has(group.name)) && (
                      <div className="todo-group-items">
                        {group.todos.map(todo => {
                          const category = categories.find(c => c.id === todo.category_id);
                          const Component = isCompactView ? CompactTodoRow : TodoCard;
                          return (
                            <div
                              key={todo.id}
                              ref={(el) => {
                                if (el && todo.id) {
                                  todoRefs.current.set(todo.id, el);
                                }
                              }}
                              onMouseEnter={() => setHighlightedTodoId(null)}
                            >
                              <Component
                                todo={todo}
                                category={category}
                                onView={handleViewTodo}
                                onComplete={handleCompleteTodo}
                                onAddToPlate={handleAddToPlate}
                                isHighlighted={highlightedTodoId === todo.id}
                                isSynced={syncedTodoIds.has(todo.id)}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </Content>

      <TaskDetailsModal
        visible={isDetailsModalVisible}
        todo={selectedTodo}
        categories={categories}
        onClose={() => {
          setIsDetailsModalVisible(false);
          setSelectedTodo(null);
        }}
        onSave={handleSaveTodo}
        onDelete={handleDeleteTodo}
      />

      <ChatFAB
        isOpen={isChatOpen}
        onClick={() => setIsChatOpen(!isChatOpen)}
      />

      <ChatPanel
        isOpen={isChatOpen}
        onClose={() => setIsChatOpen(false)}
      />
      </Layout>

      {/* Drag Overlay - shows grabbing hand cursor */}
      <DragOverlay>
        {activeDragId ? (
          <div
            style={{
              fontSize: '48px',
              cursor: 'grabbing',
              filter: 'drop-shadow(0 4px 8px rgba(0, 0, 0, 0.3))'
            }}
          >
            ✊
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
