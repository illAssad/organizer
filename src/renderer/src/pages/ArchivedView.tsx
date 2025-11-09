import React, { useState, useEffect } from 'react';
import {
  Layout,
  Typography,
  Table,
  Tag,
  Button,
  Space,
  Tooltip,
  Modal,
  App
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
import AppNavigation from '../components/AppNavigation';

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

const ArchivedViewContent: React.FC = () => {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [archivedTodos, setArchivedTodos] = useState<Todo[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTodo, setSelectedTodo] = useState<Todo | null>(null);
  const [isDetailsModalVisible, setIsDetailsModalVisible] = useState(false);

  // Controlled modal states
  const [isRestoreModalVisible, setIsRestoreModalVisible] = useState(false);
  const [todoToRestore, setTodoToRestore] = useState<Todo | null>(null);
  const [isDeleteModalVisible, setIsDeleteModalVisible] = useState(false);
  const [todoToDelete, setTodoToDelete] = useState<{id: number, title: string} | null>(null);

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

  const handleRestore = (todo: Todo) => {
    setTodoToRestore(todo);
    setIsRestoreModalVisible(true);
  };

  const handleRestoreConfirm = async () => {
    if (!todoToRestore) return;

    try {
      await fetch(`http://localhost:3456/api/todos/${todoToRestore.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'pending' })
      });
      message.success('Task restored');
      fetchData();
      setIsRestoreModalVisible(false);
      setTodoToRestore(null);
    } catch (error) {
      message.error('Failed to restore task');
    }
  };

  const handleDelete = (id: number, title: string) => {
    setTodoToDelete({ id, title });
    setIsDeleteModalVisible(true);
  };

  const handleDeleteConfirm = async () => {
    if (!todoToDelete) return;

    try {
      await fetch(`http://localhost:3456/api/todos/${todoToDelete.id}`, {
        method: 'DELETE'
      });
      message.success('Task deleted permanently');
      fetchData();
      setIsDeleteModalVisible(false);
      setTodoToDelete(null);
    } catch (error) {
      message.error('Failed to delete task');
    }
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
              onClick={() => handleDelete(record.id, record.title)}
            />
          </Tooltip>
        </Space>
      )
    }
  ];

  return (
    <Layout style={{ minHeight: '100vh', background: '#f0f2f5' }}>
      <Header className="app-header">
        <AppNavigation />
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
        onDelete={(id) => selectedTodo && handleDelete(id, selectedTodo.title)}
      />

      {/* Restore Confirmation Modal */}
      <Modal
        title="Restore Task"
        open={isRestoreModalVisible}
        onOk={handleRestoreConfirm}
        onCancel={() => {
          setIsRestoreModalVisible(false);
          setTodoToRestore(null);
        }}
        okText="Restore"
        cancelText="Cancel"
      >
        <p>Restore "{todoToRestore?.title}" back to pending status?</p>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        title="Delete Task"
        open={isDeleteModalVisible}
        onOk={handleDeleteConfirm}
        onCancel={() => {
          setIsDeleteModalVisible(false);
          setTodoToDelete(null);
        }}
        okText="Delete"
        okButtonProps={{ danger: true }}
        cancelText="Cancel"
      >
        <p>Are you sure you want to permanently delete "{todoToDelete?.title}"? This action cannot be undone.</p>
      </Modal>
    </Layout>
  );
};

// Wrap with App component for React 19 compatibility
const ArchivedView: React.FC = () => {
  return (
    <App>
      <ArchivedViewContent />
    </App>
  );
};

export default ArchivedView;
