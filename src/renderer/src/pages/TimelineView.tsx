import React, { useEffect, useState } from 'react';
import { Gantt, Task, ViewMode } from 'gantt-task-react';
import 'gantt-task-react/dist/index.css';
import { Layout, Typography, Select, Spin, Empty, message, Button } from 'antd';
import { CalendarOutlined, ArrowLeftOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';

const { Header, Content } = Layout;
const { Title } = Typography;
const { Option } = Select;

interface Todo {
  id: number;
  title: string;
  description?: string;
  status: 'pending' | 'in_progress' | 'completed' | 'hidden';
  priority: number;
  due_date?: string;
  created_at: string;
}

interface Dependency {
  id: number;
  task_id: number;
  depends_on_task_id: number;
  dependency_type: 'blocks' | 'required_for' | 'related';
}

const TimelineView: React.FC = () => {
  const navigate = useNavigate();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>(ViewMode.Day);

  useEffect(() => {
    fetchTasksAndDependencies();
  }, []);

  const fetchTasksAndDependencies = async () => {
    try {
      setLoading(true);

      // Fetch all todos
      const todosResponse = await fetch('http://localhost:3456/api/todos');
      const todos: Todo[] = await todosResponse.json();

      // Filter out completed and hidden tasks for cleaner view
      const activeTodos = todos.filter(t => t.status !== 'hidden');

      if (activeTodos.length === 0) {
        setTasks([]);
        setLoading(false);
        return;
      }

      // Fetch dependencies for all tasks
      const tasksWithDeps = await Promise.all(
        activeTodos.map(async (todo) => {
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
        // Calculate start and end dates
        const start = todo.created_at ? dayjs(todo.created_at).toDate() : new Date();
        let end: Date;

        if (todo.due_date) {
          end = dayjs(todo.due_date).toDate();
        } else {
          // If no due date, default to 7 days from creation
          end = dayjs(start).add(7, 'days').toDate();
        }

        // Ensure end is after start
        if (end <= start) {
          end = dayjs(start).add(1, 'day').toDate();
        }

        // Calculate progress based on status
        let progress = 0;
        if (todo.status === 'completed') progress = 100;
        else if (todo.status === 'in_progress') progress = 50;
        else if (todo.status === 'pending') progress = 0;

        // Map dependencies
        const dependencyIds = dependencies.map(dep => String(dep.depends_on_task_id));

        return {
          id: String(todo.id),
          name: todo.title,
          start,
          end,
          progress,
          type: 'task',
          dependencies: dependencyIds,
          styles: {
            backgroundColor: todo.status === 'completed' ? '#52c41a' :
                           todo.status === 'in_progress' ? '#1890ff' : '#faad14',
            backgroundSelectedColor: todo.status === 'completed' ? '#389e0d' :
                                     todo.status === 'in_progress' ? '#096dd9' : '#d48806',
          }
        };
      });

      setTasks(ganttTasks);
    } catch (error) {
      console.error('Failed to fetch tasks:', error);
      message.error('Failed to load timeline data');
    } finally {
      setLoading(false);
    }
  };

  const handleTaskChange = (task: Task) => {
    console.log('Task changed:', task);
    // You could update the task in the backend here
    setTasks(tasks.map(t => t.id === task.id ? task : t));
  };

  const handleTaskDelete = (task: Task) => {
    console.log('Task deleted:', task);
    // You could delete the task from the backend here
  };

  const handleProgressChange = (task: Task) => {
    console.log('Progress changed:', task);
    setTasks(tasks.map(t => t.id === task.id ? task : t));
  };

  const handleDoubleClick = (task: Task) => {
    console.log('Task double clicked:', task);
    // You could open a modal to edit the task
  };

  return (
    <Layout style={{ minHeight: '100vh', background: '#f0f2f5' }}>
      <Header style={{ background: '#fff', padding: '0 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #f0f0f0' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <CalendarOutlined style={{ fontSize: 24, color: '#1890ff' }} />
          <Title level={3} style={{ margin: 0 }}>Timeline View</Title>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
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
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/')}>
            Back to Main
          </Button>
        </div>
      </Header>

      <Content style={{ padding: 24 }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh' }}>
            <Spin size="large" tip="Loading timeline..." />
          </div>
        ) : tasks.length === 0 ? (
          <Empty
            description="No tasks to display"
            style={{ marginTop: 100 }}
          />
        ) : (
          <div style={{ background: '#fff', padding: 24, borderRadius: 8, boxShadow: '0 1px 2px rgba(0,0,0,0.1)' }}>
            <Gantt
              tasks={tasks}
              viewMode={viewMode}
              onDateChange={handleTaskChange}
              onDelete={handleTaskDelete}
              onProgressChange={handleProgressChange}
              onDoubleClick={handleDoubleClick}
              listCellWidth="200px"
              columnWidth={viewMode === ViewMode.Month ? 300 : viewMode === ViewMode.Week ? 250 : 60}
            />
          </div>
        )}

        <div style={{ marginTop: 24, padding: 16, background: '#fff', borderRadius: 8 }}>
          <Title level={5}>Legend:</Title>
          <div style={{ display: 'flex', gap: 24, marginTop: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 20, height: 20, background: '#faad14', borderRadius: 4 }} />
              <span>Pending</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 20, height: 20, background: '#1890ff', borderRadius: 4 }} />
              <span>In Progress</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 20, height: 20, background: '#52c41a', borderRadius: 4 }} />
              <span>Completed</span>
            </div>
          </div>
          <div style={{ marginTop: 12, fontSize: 12, color: '#666' }}>
            <p style={{ margin: '4px 0' }}>• Lines between tasks show dependencies</p>
            <p style={{ margin: '4px 0' }}>• Drag tasks to adjust dates</p>
            <p style={{ margin: '4px 0' }}>• Drag progress bars to update completion</p>
          </div>
        </div>
      </Content>
    </Layout>
  );
};

export default TimelineView;
