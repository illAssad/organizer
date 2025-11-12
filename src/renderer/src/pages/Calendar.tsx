import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Layout,
  Calendar,
  Badge,
  Typography,
  Select,
  Card,
  Tag,
  Space,
  Tooltip,
  Button,
  Radio
} from 'antd';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { CalendarOutlined, CheckOutlined, ClockCircleOutlined } from '@ant-design/icons';
import { useGetTodoTreeQuery, useGetCategoriesQuery, type Todo } from '../store/api';
import AppNavigation from '../components/AppNavigation';
import TaskDetailsModal from '../components/TaskDetailsModal';
import '../styles/Calendar.css';

const { Header, Content } = Layout;
const { Title, Text } = Typography;
const { Option } = Select;

type ViewMode = 'month' | 'year';

export default function CalendarPage() {
  const location = useLocation();
  const [selectedDate, setSelectedDate] = useState<Dayjs>(dayjs());
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [selectedTodo, setSelectedTodo] = useState<Todo | null>(null);
  const [isDetailsModalVisible, setIsDetailsModalVisible] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>('all');

  const { data: todos = [] } = useGetTodoTreeQuery();
  const { data: categories = [] } = useGetCategoriesQuery();

  // Handle navigation from command palette with specific date
  useEffect(() => {
    const state = location.state as { selectedDate?: string } | null;
    if (state?.selectedDate) {
      setSelectedDate(dayjs(state.selectedDate));
      // Clear the state so it doesn't persist on refresh
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  // Flatten todo tree to get all todos with due dates
  const flattenTodos = (todoList: Todo[]): Todo[] => {
    const result: Todo[] = [];
    const flatten = (items: Todo[]) => {
      items.forEach(todo => {
        result.push(todo);
        if (todo.children && todo.children.length > 0) {
          flatten(todo.children);
        }
      });
    };
    flatten(todoList);
    return result;
  };

  const allTodos = flattenTodos(todos);

  // Filter todos by status
  const filteredTodos = allTodos.filter(todo => {
    if (filterStatus === 'all') return true;
    return todo.status === filterStatus;
  });

  // Get todos for a specific date
  const getTodosForDate = (date: Dayjs): Todo[] => {
    return filteredTodos.filter(todo => {
      if (!todo.due_date) return false;
      const todoDate = dayjs(todo.due_date);
      return todoDate.isSame(date, 'day');
    });
  };

  // Get category for a todo
  const getCategory = (categoryId?: number) => {
    return categories.find(c => c.id === categoryId);
  };

  // Get priority color
  const getPriorityColor = (priority: number) => {
    if (priority >= 7) return '#ff4d4f';
    if (priority >= 4) return '#faad14';
    if (priority > 0) return '#1890ff';
    return '#d9d9d9';
  };

  // Get status color
  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return 'success';
      case 'in_progress': return 'processing';
      case 'pending': return 'warning';
      default: return 'default';
    }
  };

  // Render cell content for calendar
  const dateCellRender = (date: Dayjs) => {
    const todosForDate = getTodosForDate(date);

    if (todosForDate.length === 0) return null;

    return (
      <div className="calendar-cell-content">
        {todosForDate.slice(0, 3).map(todo => {
          const category = getCategory(todo.category_id);
          return (
            <div
              key={todo.id}
              className="calendar-todo-item"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedTodo(todo);
                setIsDetailsModalVisible(true);
              }}
              style={{
                borderLeft: `3px solid ${getPriorityColor(todo.priority)}`,
                cursor: 'pointer',
                padding: '2px 4px',
                marginBottom: '2px',
                background: todo.status === 'completed' ? '#f0f0f0' : '#fff',
                borderRadius: '2px',
                fontSize: '11px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              <Space size={2}>
                {todo.status === 'completed' && (
                  <CheckOutlined style={{ fontSize: '10px', color: '#52c41a' }} />
                )}
                {category && <span>{category.icon}</span>}
                <span style={{
                  textDecoration: todo.status === 'completed' ? 'line-through' : 'none',
                  color: todo.status === 'completed' ? '#999' : '#000'
                }}>
                  {todo.title}
                </span>
              </Space>
            </div>
          );
        })}
        {todosForDate.length > 3 && (
          <div style={{ fontSize: '10px', color: '#999', paddingLeft: '4px' }}>
            +{todosForDate.length - 3} more
          </div>
        )}
      </div>
    );
  };

  // Render month cell content
  const monthCellRender = (date: Dayjs) => {
    const month = date.month();
    const todosInMonth = filteredTodos.filter(todo => {
      if (!todo.due_date) return false;
      return dayjs(todo.due_date).month() === month;
    });

    if (todosInMonth.length === 0) return null;

    const completed = todosInMonth.filter(t => t.status === 'completed').length;
    const pending = todosInMonth.length - completed;

    return (
      <div className="calendar-month-cell">
        <div>
          <Badge status="success" text={`${completed} completed`} />
        </div>
        <div>
          <Badge status="processing" text={`${pending} pending`} />
        </div>
      </div>
    );
  };

  // Get todos for selected date (detailed view)
  const selectedDateTodos = getTodosForDate(selectedDate);

  // Count stats
  const totalTasks = filteredTodos.filter(t => t.due_date).length;
  const completedTasks = filteredTodos.filter(t => t.due_date && t.status === 'completed').length;
  const overdueTasks = filteredTodos.filter(t => {
    if (!t.due_date || t.status === 'completed') return false;
    return dayjs(t.due_date).isBefore(dayjs(), 'day');
  }).length;
  const todayTasks = getTodosForDate(dayjs()).length;

  return (
    <Layout className="calendar-container" style={{ height: '100vh', overflow: 'hidden' }}>
      <Header className="app-header">
        <AppNavigation />
      </Header>

      <Content style={{ padding: '24px', overflow: 'auto', height: 'calc(100vh - 64px)' }}>
        {/* Stats Bar */}
        <Card size="small" style={{ marginBottom: 16 }}>
          <Space split={<span style={{ color: '#d9d9d9' }}>|</span>} size="large">
            <div>
              <CalendarOutlined style={{ marginRight: 8 }} />
              <Text strong>{totalTasks}</Text>
              <Text type="secondary" style={{ marginLeft: 4 }}>Total Tasks</Text>
            </div>
            <div>
              <CheckOutlined style={{ marginRight: 8, color: '#52c41a' }} />
              <Text strong>{completedTasks}</Text>
              <Text type="secondary" style={{ marginLeft: 4 }}>Completed</Text>
            </div>
            <div>
              <ClockCircleOutlined style={{ marginRight: 8, color: '#ff4d4f' }} />
              <Text strong>{overdueTasks}</Text>
              <Text type="secondary" style={{ marginLeft: 4 }}>Overdue</Text>
            </div>
            <div>
              <Badge status="processing" />
              <Text strong>{todayTasks}</Text>
              <Text type="secondary" style={{ marginLeft: 4 }}>Due Today</Text>
            </div>
          </Space>
        </Card>

        {/* Filters */}
        <Card size="small" style={{ marginBottom: 16 }}>
          <Space>
            <Text strong>View:</Text>
            <Radio.Group
              value={viewMode}
              onChange={(e) => setViewMode(e.target.value)}
              size="small"
            >
              <Radio.Button value="month">Month</Radio.Button>
              <Radio.Button value="year">Year</Radio.Button>
            </Radio.Group>

            <Text strong style={{ marginLeft: 16 }}>Filter:</Text>
            <Select
              value={filterStatus}
              onChange={setFilterStatus}
              size="small"
              style={{ width: 150 }}
            >
              <Option value="all">All Tasks</Option>
              <Option value="pending">Pending</Option>
              <Option value="in_progress">In Progress</Option>
              <Option value="completed">Completed</Option>
            </Select>
          </Space>
        </Card>

        {/* Calendar */}
        <Card>
          <Calendar
            value={selectedDate}
            onChange={setSelectedDate}
            mode={viewMode}
            onPanelChange={(value, mode) => {
              setSelectedDate(value);
              setViewMode(mode);
            }}
            dateCellRender={dateCellRender}
            monthCellRender={monthCellRender}
          />
        </Card>

        {/* Selected Date Tasks */}
        {viewMode === 'month' && selectedDateTodos.length > 0 && (
          <Card
            title={`Tasks for ${selectedDate.format('MMMM D, YYYY')}`}
            style={{ marginTop: 16 }}
          >
            <Space direction="vertical" style={{ width: '100%' }} size="middle">
              {selectedDateTodos.map(todo => {
                const category = getCategory(todo.category_id);
                return (
                  <Card
                    key={todo.id}
                    size="small"
                    hoverable
                    onClick={() => {
                      setSelectedTodo(todo);
                      setIsDetailsModalVisible(true);
                    }}
                    style={{
                      borderLeft: `4px solid ${getPriorityColor(todo.priority)}`
                    }}
                  >
                    <Space direction="vertical" style={{ width: '100%' }} size="small">
                      <Space>
                        {category && (
                          <Tag color={category.color}>
                            {category.icon} {category.name}
                          </Tag>
                        )}
                        <Tag color={getStatusColor(todo.status)}>
                          {todo.status.replace('_', ' ').toUpperCase()}
                        </Tag>
                        <Tag color={getPriorityColor(todo.priority)}>
                          P{todo.priority}
                        </Tag>
                      </Space>
                      <Text strong style={{
                        textDecoration: todo.status === 'completed' ? 'line-through' : 'none'
                      }}>
                        {todo.title}
                      </Text>
                      {todo.description && (
                        <Text type="secondary" style={{ fontSize: '12px' }}>
                          {todo.description}
                        </Text>
                      )}
                      {todo.due_date && (
                        <Text type="secondary" style={{ fontSize: '11px' }}>
                          <ClockCircleOutlined style={{ marginRight: 4 }} />
                          {dayjs(todo.due_date).format('h:mm A')}
                        </Text>
                      )}
                    </Space>
                  </Card>
                );
              })}
            </Space>
          </Card>
        )}
      </Content>

      {/* Task Details Modal */}
      {selectedTodo && (
        <TaskDetailsModal
          visible={isDetailsModalVisible}
          todo={selectedTodo}
          categories={categories}
          onClose={() => {
            setIsDetailsModalVisible(false);
            setSelectedTodo(null);
          }}
          onSave={async () => {
            // Handled by the modal
          }}
          onDelete={async () => {
            // Handled by the modal
          }}
        />
      )}
    </Layout>
  );
}
