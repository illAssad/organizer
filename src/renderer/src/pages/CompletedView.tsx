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
  CheckCircleOutlined,
  DeleteOutlined,
  EyeOutlined,
  InboxOutlined,
  UndoOutlined,
  FolderOpenOutlined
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

const CompletedView: React.FC = () => {
  const navigate = useNavigate();
  const [completedTodos, setCompletedTodos] = useState<Todo[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTodo, setSelectedTodo] = useState<Todo | null>(null);
  const [isDetailsModalVisible, setIsDetailsModalVisible] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [todoToDelete, setTodoToDelete] = useState<number | null>(null);
  const [archiveModalVisible, setArchiveModalVisible] = useState(false);
  const [todoToArchive, setTodoToArchive] = useState<Todo | null>(null);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);

      // Fetch all todos
      const todosResponse = await fetch('http://localhost:3456/api/todos');
      const todos: Todo[] = await todosResponse.json();

      // Filter completed todos
      const completed = todos.filter(t => t.status === 'completed');
      setCompletedTodos(completed);

      // Fetch categories
      const categoriesResponse = await fetch('http://localhost:3456/api/categories');
      const categoriesData: Category[] = await categoriesResponse.json();
      setCategories(categoriesData);
    } catch (error) {
      console.error('Failed to fetch data:', error);
      message.error('Failed to load completed tasks');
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

  const handleUncomplete = async (todo: Todo) => {
    try {
      await fetch(`http://localhost:3456/api/todos/${todo.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'in_progress' })
      });
      message.success('Task marked as in progress');
      fetchData();
    } catch (error) {
      message.error('Failed to uncomplete task');
    }
  };

  const handleArchive = (todo: Todo) => {
    console.log('handleArchive called for todo:', todo.id, todo.title);
    setTodoToArchive(todo);
    setArchiveModalVisible(true);
  };

  const confirmArchive = async () => {
    if (!todoToArchive) return;

    try {
      console.log('Archiving task:', todoToArchive.id);
      const response = await fetch(`http://localhost:3456/api/todos/${todoToArchive.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'hidden' })
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('Archive failed:', response.status, errorText);
        throw new Error(`Failed to archive: ${response.status}`);
      }

      console.log('Archive successful');
      message.success('Task archived');
      setArchiveModalVisible(false);
      setTodoToArchive(null);
      fetchData();
    } catch (error) {
      console.error('Archive error:', error);
      message.error('Failed to archive task');
    }
  };

  const handleDelete = (id: number) => {
    console.log('handleDelete called with id:', id);
    setTodoToDelete(id);
    setDeleteModalVisible(true);
  };

  const confirmDelete = async () => {
    if (!todoToDelete) return;

    console.log('DELETE MODAL OK BUTTON CLICKED - Starting delete for id:', todoToDelete);
    try {
      console.log('Deleting task with id:', todoToDelete);
      const response = await fetch(`http://localhost:3456/api/todos/${todoToDelete}`, {
        method: 'DELETE'
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('Delete failed:', response.status, errorText);
        throw new Error(`Failed to delete: ${response.status}`);
      }

      console.log('Delete successful');
      message.success('Task deleted');
      setDeleteModalVisible(false);
      setTodoToDelete(null);
      fetchData();
    } catch (error) {
      console.error('Delete error:', error);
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
      title: 'Completed',
      dataIndex: 'completed_at',
      key: 'completed_at',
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
        if (!a.completed_at) return 1;
        if (!b.completed_at) return -1;
        return dayjs(b.completed_at).valueOf() - dayjs(a.completed_at).valueOf();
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
          <Tooltip title="Mark as In Progress">
            <Button
              size="small"
              icon={<UndoOutlined />}
              onClick={() => handleUncomplete(record)}
            />
          </Tooltip>
          <Tooltip title="Archive">
            <Button
              size="small"
              icon={<InboxOutlined />}
              onClick={() => handleArchive(record)}
            />
          </Tooltip>
          <Tooltip title="Delete">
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
          <CheckCircleOutlined style={{ fontSize: 24, color: '#52c41a' }} />
          <Title level={3} style={{ margin: 0 }}>
            Completed Tasks
          </Title>
        </div>
        <Space>
          <Button icon={<FolderOpenOutlined />} onClick={() => navigate('/archived')}>
            View Archived
          </Button>
          <Button onClick={() => navigate('/')}>Back to Main</Button>
        </Space>
      </Header>

      <Content style={{ padding: 24 }}>
        <div style={{ background: '#fff', padding: 24, borderRadius: 8 }}>
          <Table
            columns={columns}
            dataSource={completedTodos}
            rowKey="id"
            loading={loading}
            pagination={{
              pageSize: 20,
              showSizeChanger: true,
              showTotal: (total) => `Total ${total} completed tasks`
            }}
            locale={{
              emptyText: (
                <div style={{ padding: '50px 0', color: '#999' }}>
                  <CheckCircleOutlined style={{ fontSize: 48, color: '#d9d9d9' }} />
                  <p style={{ marginTop: 16 }}>No completed tasks yet</p>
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

      {/* Delete Confirmation Modal */}
      <Modal
        title="Delete Task"
        open={deleteModalVisible}
        onOk={confirmDelete}
        onCancel={() => {
          setDeleteModalVisible(false);
          setTodoToDelete(null);
        }}
        okText="Delete"
        okType="danger"
        cancelText="Cancel"
      >
        <p>Are you sure you want to permanently delete this task? This action cannot be undone.</p>
      </Modal>

      {/* Archive Confirmation Modal */}
      <Modal
        title="Archive Task"
        open={archiveModalVisible}
        onOk={confirmArchive}
        onCancel={() => {
          setArchiveModalVisible(false);
          setTodoToArchive(null);
        }}
        okText="Archive"
        okType="danger"
        cancelText="Cancel"
      >
        <p>Are you sure you want to archive "{todoToArchive?.title}"? This will hide it from all views.</p>
      </Modal>
    </Layout>
  );
};

export default CompletedView;
