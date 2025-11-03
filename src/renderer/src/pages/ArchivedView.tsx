import React, { useState, useEffect } from 'react';
import {
  Layout,
  Typography,
  Table,
  Tag,
  Button,
  Space,
  message,
  Tooltip,
  Modal
} from 'antd';
import {
  InboxOutlined,
  DeleteOutlined,
  EyeOutlined,
  UndoOutlined
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import TaskDetailsModal from '../components/TaskDetailsModal';

dayjs.extend(relativeTime);

const { Header, Content } = Layout;
const { Title } = Typography;

interface Todo {
  id: number;
  title: string;
  description?: string;
  details?: string;
  parent_id?: number;
  category_id?: number;
  status: 'pending' | 'in_progress' | 'completed' | 'hidden';
  priority: number;
  due_date?: string;
  created_at: string;
  updated_at: string;
  completed_at?: string;
}

interface Category {
  id: number;
  name: string;
  color: string;
  icon: string;
}

const ArchivedView: React.FC = () => {
  const navigate = useNavigate();
  const [archivedTodos, setArchivedTodos] = useState<Todo[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTodo, setSelectedTodo] = useState<Todo | null>(null);
  const [isDetailsModalVisible, setIsDetailsModalVisible] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);

      // Fetch all todos
      const todosResponse = await fetch('http://localhost:3456/api/todos');
      const todos: Todo[] = await todosResponse.json();

      // Filter archived (hidden) todos
      const archived = todos.filter(t => t.status === 'hidden');
      setArchivedTodos(archived);

      // Fetch categories
      const categoriesResponse = await fetch('http://localhost:3456/api/categories');
      const categoriesData: Category[] = await categoriesResponse.json();
      setCategories(categoriesData);
    } catch (error) {
      console.error('Failed to fetch data:', error);
      message.error('Failed to load archived tasks');
    } finally {
      setLoading(false);
    }
  };

  const handleViewTodo = (todo: Todo) => {
    setSelectedTodo(todo);
    setIsDetailsModalVisible(true);
  };

  const handleUpdateTodo = async (id: number, updates: Partial<Todo>) => {
    try {
      await fetch(`http://localhost:3456/api/todos/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates)
      });
      message.success('Todo updated successfully');
      fetchData();
    } catch (error) {
      message.error('Failed to update todo');
      throw error;
    }
  };

  const handleRestore = async (todo: Todo) => {
    Modal.confirm({
      title: 'Restore Task',
      content: `Restore "${todo.title}" back to pending status?`,
      okText: 'Restore',
      cancelText: 'Cancel',
      onOk: async () => {
        try {
          await fetch(`http://localhost:3456/api/todos/${todo.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'pending' })
          });
          message.success('Task restored');
          fetchData();
        } catch (error) {
          message.error('Failed to restore task');
        }
      }
    });
  };

  const handleDelete = async (id: number) => {
    Modal.confirm({
      title: 'Delete Task',
      content: 'Are you sure you want to permanently delete this task? This action cannot be undone.',
      okText: 'Delete',
      okType: 'danger',
      cancelText: 'Cancel',
      onOk: async () => {
        try {
          await fetch(`http://localhost:3456/api/todos/${id}`, {
            method: 'DELETE'
          });
          message.success('Task deleted permanently');
          fetchData();
        } catch (error) {
          message.error('Failed to delete task');
          throw error;
        }
      }
    });
  };

  const getPriorityColor = (priority: number) => {
    if (priority >= 7) return 'red';
    if (priority >= 4) return 'orange';
    if (priority > 0) return 'blue';
    return 'default';
  };

  const columns = [
    {
      title: 'Title',
      dataIndex: 'title',
      key: 'title',
      width: '30%',
      render: (text: string, record: Todo) => (
        <Button type="link" onClick={() => handleViewTodo(record)}>
          {text}
        </Button>
      )
    },
    {
      title: 'Category',
      dataIndex: 'category_id',
      key: 'category',
      width: '15%',
      render: (categoryId: number) => {
        const category = categories.find(c => c.id === categoryId);
        return category ? (
          <Tag color={category.color}>
            {category.icon} {category.name}
          </Tag>
        ) : null;
      }
    },
    {
      title: 'Priority',
      dataIndex: 'priority',
      key: 'priority',
      width: '10%',
      render: (priority: number) => (
        <Tag color={getPriorityColor(priority)}>{priority || 0}</Tag>
      )
    },
    {
      title: 'Archived',
      dataIndex: 'updated_at',
      key: 'updated_at',
      width: '15%',
      render: (date: string) => {
        if (!date) return '-';
        return (
          <Tooltip title={dayjs(date).format('MMM D, YYYY h:mm A')}>
            {dayjs(date).fromNow()}
          </Tooltip>
        );
      },
      sorter: (a: Todo, b: Todo) => {
        if (!a.updated_at) return 1;
        if (!b.updated_at) return -1;
        return dayjs(b.updated_at).valueOf() - dayjs(a.updated_at).valueOf();
      },
      defaultSortOrder: 'ascend' as const
    },
    {
      title: 'Actions',
      key: 'actions',
      width: '20%',
      render: (_: any, record: Todo) => (
        <Space size="small">
          <Tooltip title="View Details">
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => handleViewTodo(record)}
            />
          </Tooltip>
          <Tooltip title="Restore to Pending">
            <Button
              size="small"
              type="primary"
              icon={<UndoOutlined />}
              onClick={() => handleRestore(record)}
            />
          </Tooltip>
          <Tooltip title="Delete Permanently">
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              onClick={() => handleDelete(record.id)}
            />
          </Tooltip>
        </Space>
      )
    }
  ];

  return (
    <Layout style={{ minHeight: '100vh', background: '#f0f2f5' }}>
      <Header
        style={{
          background: '#fff',
          padding: '0 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid #f0f0f0'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <InboxOutlined style={{ fontSize: 24, color: '#8c8c8c' }} />
          <Title level={3} style={{ margin: 0 }}>
            Archived Tasks
          </Title>
        </div>
        <Button onClick={() => navigate('/')}>Back to Main</Button>
      </Header>

      <Content style={{ padding: 24 }}>
        <div style={{ background: '#fff', padding: 24, borderRadius: 8 }}>
          <Table
            columns={columns}
            dataSource={archivedTodos}
            rowKey="id"
            loading={loading}
            pagination={{
              pageSize: 20,
              showSizeChanger: true,
              showTotal: (total) => `Total ${total} archived tasks`
            }}
            locale={{
              emptyText: (
                <div style={{ padding: '50px 0', color: '#999' }}>
                  <InboxOutlined style={{ fontSize: 48, color: '#d9d9d9' }} />
                  <p style={{ marginTop: 16 }}>No archived tasks</p>
                </div>
              )
            }}
          />
        </div>
      </Content>

      <TaskDetailsModal
        visible={isDetailsModalVisible}
        todo={selectedTodo}
        categories={categories}
        onClose={() => {
          setIsDetailsModalVisible(false);
          setSelectedTodo(null);
        }}
        onSave={handleUpdateTodo}
        onDelete={handleDelete}
      />
    </Layout>
  );
};

export default ArchivedView;
