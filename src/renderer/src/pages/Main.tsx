import { useState, useMemo, useEffect } from 'react';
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
  Switch
} from 'antd';
import { DndContext, DragEndEvent, DragStartEvent, DragOverlay, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import {
  PlusOutlined,
  SettingOutlined,
  AppstoreOutlined,
  UnorderedListOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  InboxOutlined,
  DragOutlined,
  LineChartOutlined
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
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
import { sortTodosRecursive, SortOption } from '../utils/todoSorting';
import { groupTodos, GroupOption } from '../utils/todoGrouping';

const { Header, Content } = Layout;
const { Title } = Typography;
const { Option } = Select;

export default function Main() {
  const navigate = useNavigate();
  const { data: todos = [], isLoading: loading } = useGetTodoTreeQuery();
  const { data: categories = [] } = useGetCategoriesQuery();
  const [createTodo] = useCreateTodoMutation();
  const [updateTodo] = useUpdateTodoMutation();
  const [completeTodo] = useCompleteTodoMutation();
  const [deleteTodo] = useDeleteTodoMutation();
  const [addToPlate] = useAddToPlateMutation();
  const [removeFromPlate] = useRemoveFromPlateMutation();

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

  const openSettings = () => {
    navigate('/settings');
  };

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
        await createTodo(updates).unwrap();
        message.success('Todo created successfully');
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

  // Apply sorting and grouping
  const organizedTodos = useMemo(() => {
    // First, sort the todos
    const sorted = sortTodosRecursive(todos, sortBy);

    // Then, group them
    const groups = groupTodos(sorted, groupBy, categories);

    // Expand all groups by default when grouping changes
    if (groupBy !== 'none' && expandedGroups.size === 0) {
      setExpandedGroups(new Set(groups.map(g => g.name)));
    }

    return groups;
  }, [todos, sortBy, groupBy, categories]);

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
        <Title
          level={3}
          style={{ color: 'white', margin: 0, cursor: 'pointer' }}
          onClick={() => navigate('/')}
        >
          Sticky Todo App
        </Title>
        <Space>
          <Button icon={<LineChartOutlined />} onClick={() => navigate('/metrics')}>
            Metrics
          </Button>
          <Button icon={<CheckCircleOutlined />} onClick={() => navigate('/completed')}>
            Completed
          </Button>
          <Button icon={<InboxOutlined />} onClick={() => navigate('/archived')}>
            Archive
          </Button>
          <Button icon={<CalendarOutlined />} onClick={() => navigate('/timeline')}>
            Timeline
          </Button>
          <Button icon={<SettingOutlined />} onClick={openSettings}>
            Settings
          </Button>
        </Space>
      </Header>

      <Content className="app-content">
        {/* Action Bar */}
        <Row gutter={16} style={{ marginBottom: 16 }}>
          <Col>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={handleCreateTodo}
              size="large"
            >
              Add New Todo
            </Button>
          </Col>
        </Row>

        {/* Today's Plate Widget */}
        <Row gutter={16} style={{ marginBottom: 16 }}>
          <Col span={24}>
            <PlateWidget />
          </Col>
        </Row>

        {/* Toolbar: Sort and Group */}
        <Row gutter={16} style={{ marginBottom: 24 }}>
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
                            <Component
                              key={todo.id}
                              todo={todo}
                              category={category}
                              onView={handleViewTodo}
                              onComplete={handleCompleteTodo}
                              onAddToPlate={handleAddToPlate}
                            />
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
