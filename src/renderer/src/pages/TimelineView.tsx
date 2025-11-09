import React, { useEffect, useState, useMemo } from 'react';
import { Gantt, Task, ViewMode } from 'gantt-task-react';
import 'gantt-task-react/dist/index.css';
import {
  Layout, Typography, Select, Spin, Empty, message, Button,
  Checkbox, DatePicker, Slider, Space, Tag, Tooltip, Card, Divider, Row, Col
} from 'antd';
import {
  CalendarOutlined, FilterOutlined, ClearOutlined,
  SortAscendingOutlined, DownOutlined, UpOutlined
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import AppNavigation from '../components/AppNavigation';
import {
  filterTodos,
  TimelineFilters,
  defaultFilters,
  loadFilters,
  saveFilters,
  getDateRangePreset,
  getPriorityColor,
  formatCompactDate,
  formatFullDate,
  type Todo as FilterTodo
} from '../utils/timelineFiltering';
import { SortOption, sortTodosRecursive } from '../utils/todoSorting';

const { Header, Content } = Layout;
const { Title, Text } = Typography;
const { Option } = Select;
const { RangePicker } = DatePicker;

/**
 * Adjust color brightness by a percentage (-100 to 100)
 * Negative values darken, positive values lighten
 */
function adjustColorBrightness(color: string, percent: number): string {
  // Remove # if present
  const hex = color.replace('#', '');

  // Parse RGB
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);

  // Adjust brightness
  const adjust = (value: number) => {
    const adjusted = value + (value * percent / 100);
    return Math.max(0, Math.min(255, Math.round(adjusted)));
  };

  const newR = adjust(r);
  const newG = adjust(g);
  const newB = adjust(b);

  // Convert back to hex
  return `#${newR.toString(16).padStart(2, '0')}${newG.toString(16).padStart(2, '0')}${newB.toString(16).padStart(2, '0')}`;
}

interface Todo {
  id: number;
  title: string;
  description?: string;
  status: 'pending' | 'in_progress' | 'completed' | 'hidden';
  priority: number;
  due_date?: string;
  created_at: string;
  category_id?: number;
  timeline_order?: number | null;
  dependencyTypes?: Map<number, 'blocks' | 'required_for' | 'related'>;
}

interface Category {
  id: number;
  name: string;
  color: string;
  icon: string;
}

interface Dependency {
  id: number;
  task_id: number;
  depends_on_task_id: number;
  dependency_type: 'blocks' | 'required_for' | 'related';
}

const TimelineView: React.FC = () => {
  const navigate = useNavigate();
  const [allTodos, setAllTodos] = useState<Todo[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>(ViewMode.Day);
  const [filters, setFilters] = useState<TimelineFilters>(loadFilters());
  const [sortBy, setSortBy] = useState<SortOption>('none');
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    fetchTasksAndDependencies();
    fetchCategories();
  }, []);

  // Save filters when they change
  useEffect(() => {
    saveFilters(filters);
  }, [filters]);

  const fetchCategories = async () => {
    try {
      const response = await fetch('http://localhost:3456/api/categories');
      const cats: Category[] = await response.json();
      setCategories(cats);
    } catch (error) {
      console.error('Failed to fetch categories:', error);
    }
  };

  const fetchTasksAndDependencies = async () => {
    try {
      setLoading(true);

      // Fetch all todos
      const todosResponse = await fetch('http://localhost:3456/api/todos');
      const todos: Todo[] = await todosResponse.json();

      // Store all todos for filtering
      setAllTodos(todos.filter(t => t.status !== 'hidden'));
    } catch (error) {
      console.error('Failed to fetch tasks:', error);
      message.error('Failed to load timeline data');
    } finally {
      setLoading(false);
    }
  };

  // Apply filters and sorting
  const filteredTodos = useMemo(() => {
    let result = filterTodos(allTodos, filters);

    if (sortBy !== 'none') {
      result = sortTodosRecursive(result, sortBy);
    } else {
      // When no explicit sort is selected, use timeline_order if available
      // Tasks with timeline_order come first (sorted by order), then others (sorted by created_at)
      result = [...result].sort((a, b) => {
        const aOrder = a.timeline_order;
        const bOrder = b.timeline_order;

        // Both have timeline_order
        if (aOrder != null && bOrder != null) {
          return aOrder - bOrder;
        }

        // Only a has timeline_order
        if (aOrder != null) {
          return -1;
        }

        // Only b has timeline_order
        if (bOrder != null) {
          return 1;
        }

        // Neither has timeline_order, sort by created_at
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      });
    }

    return result;
  }, [allTodos, filters, sortBy]);

  // Convert filtered todos to Gantt tasks
  const tasks = useMemo(async () => {
    if (filteredTodos.length === 0) return [];

    // Fetch dependencies for filtered tasks
    const tasksWithDeps = await Promise.all(
      filteredTodos.map(async (todo) => {
        try {
          const depsResponse = await fetch(`http://localhost:3456/api/todos/${todo.id}/dependencies`);
          const deps: Dependency[] = await depsResponse.json();
          return { todo, dependencies: deps };
        } catch (error) {
          console.error(`Failed to fetch dependencies for task ${todo.id}:`, error);
          return { todo, dependencies: [] };
        }
      })
    );

    // Convert to Gantt task format
    const ganttTasks: Task[] = tasksWithDeps.map(({ todo, dependencies }) => {
      const start = todo.created_at ? dayjs(todo.created_at).toDate() : new Date();
      let end: Date;

      if (todo.due_date) {
        end = dayjs(todo.due_date).toDate();
      } else {
        end = dayjs(start).add(7, 'days').toDate();
      }

      if (end <= start) {
        end = dayjs(start).add(1, 'day').toDate();
      }

      let progress = 0;
      if (todo.status === 'completed') progress = 100;
      else if (todo.status === 'in_progress') progress = 50;

      const dependencyIds = dependencies.map(dep => String(dep.depends_on_task_id));

      // Store dependency types for potential future use
      const depTypes = new Map<number, 'blocks' | 'required_for' | 'related'>();
      dependencies.forEach(dep => {
        depTypes.set(dep.depends_on_task_id, dep.dependency_type);
      });

      // Add visual indicators for dependencies in the task name
      let nameWithIndicators = todo.title;
      const blocksDeps = dependencies.filter(d => d.dependency_type === 'blocks').length;
      const requiredDeps = dependencies.filter(d => d.dependency_type === 'required_for').length;
      const relatedDeps = dependencies.filter(d => d.dependency_type === 'related').length;

      // Add dependency indicators to the name
      let depIndicators = '';
      if (blocksDeps > 0) depIndicators += ' 🚫';
      if (requiredDeps > 0) depIndicators += ' ⚡';
      if (relatedDeps > 0) depIndicators += ' 🔗';

      // Get category color if available
      const category = todo.category_id ? categories.find(c => c.id === todo.category_id) : undefined;
      const priorityColor = getPriorityColor(todo.priority);

      // Use category color if available, otherwise use status color
      let backgroundColor: string;
      let backgroundSelectedColor: string;

      if (category && category.color) {
        // Use category color
        backgroundColor = category.color;
        // Create a darker shade for selected state (reduce lightness by ~15%)
        backgroundSelectedColor = adjustColorBrightness(category.color, -20);
      } else {
        // Fallback to status color
        backgroundColor = todo.status === 'completed' ? '#52c41a' :
                         todo.status === 'in_progress' ? '#1890ff' : '#faad14';
        backgroundSelectedColor = todo.status === 'completed' ? '#389e0d' :
                                 todo.status === 'in_progress' ? '#096dd9' : '#d48806';
      }

      return {
        id: String(todo.id),
        name: `${todo.title}${depIndicators}${todo.priority >= 7 ? ' 🔴' : todo.priority >= 4 ? ' 🟡' : ''}`,
        start,
        end,
        progress,
        type: 'task',
        dependencies: dependencyIds,
        styles: {
          backgroundColor,
          backgroundSelectedColor,
          progressColor: priorityColor,
          progressSelectedColor: priorityColor,
        }
      };
    });

    return ganttTasks;
  }, [filteredTodos, categories]);

  // Use state to hold async-computed tasks
  const [ganttTasks, setGanttTasks] = useState<Task[]>([]);

  useEffect(() => {
    tasks.then(setGanttTasks);
  }, [tasks]);

  const handleTaskChange = async (task: Task) => {
    console.log('Task changed:', task);

    // Update the due_date in the backend
    try {
      const todoId = parseInt(task.id);
      const newDueDate = dayjs(task.end).toISOString();

      const response = await fetch(`http://localhost:3456/api/todos/${todoId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ due_date: newDueDate })
      });

      if (!response.ok) {
        throw new Error('Failed to update task date');
      }

      // Update local state
      setGanttTasks(ganttTasks.map(t => t.id === task.id ? task : t));

      // Refresh the tasks to ensure consistency
      await fetchTasksAndDependencies();

      message.success('Task rescheduled successfully');
    } catch (error) {
      console.error('Failed to update task:', error);
      message.error('Failed to reschedule task');
    }
  };

  const handleTaskDelete = (task: Task) => {
    console.log('Task deleted:', task);
  };

  const handleProgressChange = async (task: Task) => {
    console.log('Progress changed:', task);

    // Update the status in the backend based on progress
    try {
      const todoId = parseInt(task.id);
      let newStatus: 'pending' | 'in_progress' | 'completed';

      if (task.progress === 100) {
        newStatus = 'completed';
      } else if (task.progress > 0) {
        newStatus = 'in_progress';
      } else {
        newStatus = 'pending';
      }

      const response = await fetch(`http://localhost:3456/api/todos/${todoId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });

      if (!response.ok) {
        throw new Error('Failed to update task progress');
      }

      // Update local state
      setGanttTasks(ganttTasks.map(t => t.id === task.id ? task : t));

      // Refresh the tasks to ensure consistency
      await fetchTasksAndDependencies();

      message.success('Task progress updated successfully');
    } catch (error) {
      console.error('Failed to update task progress:', error);
      message.error('Failed to update task progress');
    }
  };

  const handleDoubleClick = (task: Task) => {
    console.log('Task double clicked:', task);
  };

  const updateFilter = (key: keyof TimelineFilters, value: any) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  };

  const handleClearFilters = () => {
    setFilters(defaultFilters);
    setSortBy('none');
    message.success('Filters cleared');
  };

  const handleDateRangePreset = (preset: string) => {
    const range = getDateRangePreset(preset);
    if (range) {
      updateFilter('dateRangeStart', range.start);
      updateFilter('dateRangeEnd', range.end);
    }
  };

  const handleDateRange = (dates: any) => {
    if (dates && dates.length === 2) {
      updateFilter('dateRangeStart', dates[0].toISOString());
      updateFilter('dateRangeEnd', dates[1].toISOString());
    } else {
      updateFilter('dateRangeStart', undefined);
      updateFilter('dateRangeEnd', undefined);
    }
  };

  return (
    <Layout style={{ height: '100vh', overflow: 'hidden', background: '#f0f2f5' }}>
      <Header style={{
        background: '#001529',
        padding: '0 24px',
        borderBottom: '1px solid #f0f0f0'
      }}>
        <AppNavigation />
      </Header>

      <Content style={{ padding: 24, overflow: 'auto', height: 'calc(100vh - 64px)' }}>
        {/* View Controls */}
        <Card style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <Button
              icon={showFilters ? <UpOutlined /> : <DownOutlined />}
              onClick={() => setShowFilters(!showFilters)}
            >
              {showFilters ? 'Hide' : 'Show'} Filters
            </Button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Text strong>View Mode:</Text>
              <Select
                value={viewMode}
                onChange={setViewMode}
                style={{ width: 150 }}
              >
                <Option value={ViewMode.Hour}>Hour</Option>
                <Option value={ViewMode.QuarterDay}>Quarter Day</Option>
                <Option value={ViewMode.HalfDay}>Half Day</Option>
                <Option value={ViewMode.Day}>Day</Option>
                <Option value={ViewMode.Week}>Week</Option>
                <Option value={ViewMode.Month}>Month</Option>
                <Option value={ViewMode.Year}>Year</Option>
              </Select>
            </div>
          </div>
        </Card>

        {/* Filter Toolbar */}
        {showFilters && (
          <Card style={{ marginBottom: 16 }}>
            <Row gutter={[16, 16]}>
              {/* Status Filter */}
              <Col span={24} md={12} lg={6}>
                <Text strong>Status:</Text>
                <div style={{ marginTop: 8 }}>
                  <Checkbox.Group
                    value={filters.statuses}
                    onChange={(values) => updateFilter('statuses', values)}
                    style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
                  >
                    <Checkbox value="pending">Pending</Checkbox>
                    <Checkbox value="in_progress">In Progress</Checkbox>
                    <Checkbox value="completed">Completed</Checkbox>
                  </Checkbox.Group>
                </div>
              </Col>

              {/* Category Filter */}
              <Col span={24} md={12} lg={6}>
                <Text strong>Category:</Text>
                <Select
                  mode="multiple"
                  style={{ width: '100%', marginTop: 8 }}
                  placeholder="All categories"
                  value={filters.categories}
                  onChange={(values) => updateFilter('categories', values)}
                  maxTagCount="responsive"
                >
                  {categories.map(cat => (
                    <Option key={cat.id} value={cat.id}>
                      <span>{cat.icon} {cat.name}</span>
                    </Option>
                  ))}
                </Select>
                <Checkbox
                  checked={filters.includeUncategorized}
                  onChange={(e) => updateFilter('includeUncategorized', e.target.checked)}
                  style={{ marginTop: 4 }}
                >
                  Include uncategorized
                </Checkbox>
              </Col>

              {/* Priority Filter */}
              <Col span={24} md={12} lg={6}>
                <Text strong>Priority: {filters.priorityMin}-{filters.priorityMax}</Text>
                <Slider
                  range
                  min={0}
                  max={10}
                  value={[filters.priorityMin, filters.priorityMax]}
                  onChange={(values) => {
                    updateFilter('priorityMin', values[0]);
                    updateFilter('priorityMax', values[1]);
                  }}
                  marks={{ 0: '0', 3: 'Low', 6: 'Med', 10: 'High' }}
                  style={{ marginTop: 16 }}
                />
              </Col>

              {/* Date Range Filter */}
              <Col span={24} md={12} lg={6}>
                <Text strong>Date Range:</Text>
                <Space direction="vertical" style={{ width: '100%', marginTop: 8 }}>
                  <Space wrap>
                    <Button size="small" onClick={() => handleDateRangePreset('this_week')}>This Week</Button>
                    <Button size="small" onClick={() => handleDateRangePreset('this_month')}>This Month</Button>
                  </Space>
                  <RangePicker
                    value={[
                      filters.dateRangeStart ? dayjs(filters.dateRangeStart) : null,
                      filters.dateRangeEnd ? dayjs(filters.dateRangeEnd) : null
                    ]}
                    onChange={handleDateRange}
                    style={{ width: '100%' }}
                  />
                </Space>
              </Col>
            </Row>

            <Divider style={{ margin: '16px 0' }} />

            <Row gutter={16} align="middle">
              {/* Sort Options */}
              <Col>
                <Space>
                  <SortAscendingOutlined />
                  <Text strong>Sort by:</Text>
                  <Select
                    value={sortBy}
                    onChange={setSortBy}
                    style={{ width: 180 }}
                  >
                    <Option value="none">None (Manual Order)</Option>
                    <Option value="due_date">Due Date</Option>
                    <Option value="priority">Priority</Option>
                    <Option value="created_date">Created Date</Option>
                    <Option value="title">Title (A-Z)</Option>
                  </Select>
                </Space>
              </Col>

              <Col flex="auto" />

              {/* Clear Filters */}
              <Col>
                <Button
                  icon={<ClearOutlined />}
                  onClick={handleClearFilters}
                  danger
                >
                  Clear All Filters
                </Button>
              </Col>
            </Row>

            {/* Task Count */}
            <div style={{ marginTop: 12, textAlign: 'center' }}>
              <Text type="secondary">
                Showing {filteredTodos.length} of {allTodos.length} tasks
              </Text>
            </div>
          </Card>
        )}

        {/* Timeline Chart */}
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh' }}>
            <Spin size="large" tip="Loading timeline..." />
          </div>
        ) : ganttTasks.length === 0 ? (
          <Empty
            description={allTodos.length === 0 ? "No tasks to display" : "No tasks match the current filters"}
            style={{ marginTop: 100 }}
          >
            {allTodos.length > 0 && (
              <Button type="primary" onClick={handleClearFilters}>
                Clear Filters
              </Button>
            )}
          </Empty>
        ) : (
          <div style={{ background: '#fff', padding: 24, borderRadius: 8, boxShadow: '0 1px 2px rgba(0,0,0,0.1)' }}>
            <Gantt
              tasks={ganttTasks}
              viewMode={viewMode}
              onDateChange={handleTaskChange}
              onDelete={handleTaskDelete}
              onProgressChange={handleProgressChange}
              onDoubleClick={handleDoubleClick}
              listCellWidth="220px"
              columnWidth={viewMode === ViewMode.Month ? 300 : viewMode === ViewMode.Week ? 250 : 60}
              locale="en-US"
            />
          </div>
        )}

        {/* Legend */}
        <div style={{ marginTop: 24, padding: 16, background: '#fff', borderRadius: 8 }}>
          <Title level={5}>Legend:</Title>
          <Row gutter={[24, 12]}>
            <Col span={24} md={8}>
              <Space direction="vertical" size="small">
                <div><strong>Task Bar Colors:</strong></div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 12 }}>
                  <span style={{ fontSize: 12, color: '#666' }}>Category color (if assigned), otherwise status color:</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 12 }}>
                  <div style={{ width: 20, height: 20, background: '#faad14', borderRadius: 4 }} />
                  <span>Pending</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 12 }}>
                  <div style={{ width: 20, height: 20, background: '#1890ff', borderRadius: 4 }} />
                  <span>In Progress</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 12 }}>
                  <div style={{ width: 20, height: 20, background: '#52c41a', borderRadius: 4 }} />
                  <span>Completed</span>
                </div>
              </Space>
            </Col>
            <Col span={24} md={8}>
              <Space direction="vertical" size="small">
                <div><strong>Priority Indicators:</strong></div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span>🔴</span>
                  <span>High Priority (7-10)</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span>🟡</span>
                  <span>Medium Priority (4-6)</span>
                </div>
                <div style={{ marginTop: 8, fontSize: 12, color: '#666' }}>
                  Priority also colors the progress bar
                </div>
              </Space>
            </Col>
            <Col span={24} md={8}>
              <Space direction="vertical" size="small">
                <div><strong>Dependency Indicators:</strong></div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span>🚫</span>
                  <span>Blocks other tasks</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span>⚡</span>
                  <span>Required for other tasks</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span>🔗</span>
                  <span>Related to other tasks</span>
                </div>
                <div style={{ marginTop: 8, fontSize: 12, color: '#666' }}>
                  Arrows connect dependent tasks
                </div>
              </Space>
            </Col>
          </Row>
          <div style={{ marginTop: 12, fontSize: 12, color: '#666' }}>
            <p style={{ margin: '4px 0' }}>• Drag tasks horizontally to adjust dates</p>
            <p style={{ margin: '4px 0' }}>• Drag progress bars to update completion status</p>
            <p style={{ margin: '4px 0' }}>• Double-click tasks to view details</p>
          </div>
        </div>
      </Content>
    </Layout>
  );
};

export default TimelineView;
