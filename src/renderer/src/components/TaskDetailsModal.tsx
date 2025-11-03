import React, { useState, useEffect } from 'react';
import { Modal, Form, Input, Select, DatePicker, InputNumber, Button, Space, List, Tag, Typography, Divider, message } from 'antd';
import { LinkOutlined, DeleteOutlined, CheckCircleOutlined, ClockCircleOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';

const { TextArea } = Input;
const { Option } = Select;
const { Text } = Typography;

export interface Todo {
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

export interface Category {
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
  task: Todo;
}

interface TaskDetailsModalProps {
  visible: boolean;
  todo: Todo | null;
  categories: Category[];
  onClose: () => void;
  onSave: (id: number, updates: Partial<Todo>) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

const TaskDetailsModal: React.FC<TaskDetailsModalProps> = ({
  visible,
  todo,
  categories,
  onClose,
  onSave,
  onDelete,
}) => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [dependencies, setDependencies] = useState<Dependency[]>([]);
  const [dependents, setDependents] = useState<Dependency[]>([]);
  const [availableTodos, setAvailableTodos] = useState<Todo[]>([]);
  const [selectedDependency, setSelectedDependency] = useState<number | null>(null);
  const [pendingDependencies, setPendingDependencies] = useState<number[]>([]); // For new tasks

  useEffect(() => {
    if (todo && visible) {
      // Clear selected dependency whenever modal opens
      setSelectedDependency(null);

      if (todo.id === 0) {
        // New todo - use defaults
        const defaultCategory = localStorage.getItem('defaultCategory');
        const defaultStatus = localStorage.getItem('defaultStatus') || 'pending';
        const defaultPriority = parseInt(localStorage.getItem('defaultPriority') || '0');

        form.setFieldsValue({
          title: '',
          description: '',
          details: '',
          category_id: defaultCategory ? parseInt(defaultCategory) : undefined,
          status: defaultStatus,
          priority: defaultPriority,
          due_date: null,
        });

        // Reset pending dependencies for new task
        setPendingDependencies([]);
      } else {
        // Existing todo - use its values
        form.setFieldsValue({
          title: todo.title,
          description: todo.description,
          details: todo.details,
          category_id: todo.category_id,
          status: todo.status,
          priority: todo.priority,
          due_date: todo.due_date ? dayjs(todo.due_date) : null,
        });
      }
    }
  }, [todo, visible, form]);

  // Fetch dependencies and available todos
  useEffect(() => {
    const fetchDependencies = async () => {
      if (!todo || !visible) return;

      try {
        if (todo.id === 0) {
          // New task - just fetch all available todos
          const todosResponse = await fetch('http://localhost:3456/api/todos');
          const todosData = await todosResponse.json();
          setAvailableTodos(todosData);
        } else {
          // Existing task - fetch dependencies, dependents, and available todos
          // Fetch dependencies (tasks this task depends on)
          const depsResponse = await fetch(`http://localhost:3456/api/todos/${todo.id}/dependencies`);
          const depsData = await depsResponse.json();
          setDependencies(depsData);

          // Fetch dependents (tasks that depend on this task)
          const dependentsResponse = await fetch(`http://localhost:3456/api/todos/${todo.id}/dependents`);
          const dependentsData = await dependentsResponse.json();
          setDependents(dependentsData);

          // Fetch all todos to populate the dropdown for adding dependencies
          const todosResponse = await fetch('http://localhost:3456/api/todos');
          const todosData = await todosResponse.json();
          // Filter out the current task and tasks that are already dependencies
          const filtered = todosData.filter((t: Todo) =>
            t.id !== todo.id &&
            !depsData.some((d: Dependency) => d.depends_on_task_id === t.id)
          );
          setAvailableTodos(filtered);
        }
      } catch (error) {
        console.error('Failed to fetch dependencies:', error);
      }
    };

    fetchDependencies();
  }, [todo, visible]);

  const handleAddDependencyForNew = () => {
    if (!selectedDependency) return;

    // For new tasks, just add to pending list
    if (!pendingDependencies.includes(selectedDependency)) {
      setPendingDependencies([...pendingDependencies, selectedDependency]);
    }
    setSelectedDependency(null);
  };

  const handleRemovePendingDependency = (depId: number) => {
    setPendingDependencies(pendingDependencies.filter(id => id !== depId));
  };

  const handleAddDependency = async () => {
    if (!todo || !selectedDependency) return;

    // For new tasks, use the pending dependency handler
    if (todo.id === 0) {
      handleAddDependencyForNew();
      return;
    }

    try {
      const response = await fetch('http://localhost:3456/api/dependencies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task_id: todo.id,
          depends_on_task_id: selectedDependency,
          dependency_type: 'blocks'
        })
      });

      if (!response.ok) {
        const error = await response.json();
        message.error(error.error || 'Failed to add dependency');
        return;
      }

      message.success('Dependency added');
      setSelectedDependency(null);

      // Refresh dependencies
      const depsResponse = await fetch(`http://localhost:3456/api/todos/${todo.id}/dependencies`);
      const depsData = await depsResponse.json();
      setDependencies(depsData);

      // Update available todos
      const todosResponse = await fetch('http://localhost:3456/api/todos');
      const todosData = await todosResponse.json();
      const filtered = todosData.filter((t: Todo) =>
        t.id !== todo.id &&
        !depsData.some((d: Dependency) => d.depends_on_task_id === t.id)
      );
      setAvailableTodos(filtered);
    } catch (error) {
      console.error('Failed to add dependency:', error);
      message.error('Failed to add dependency');
    }
  };

  const handleRemoveDependency = async (dependencyId: number) => {
    if (!todo) return;

    try {
      await fetch(`http://localhost:3456/api/dependencies/${dependencyId}`, {
        method: 'DELETE'
      });

      message.success('Dependency removed');

      // Refresh dependencies
      const depsResponse = await fetch(`http://localhost:3456/api/todos/${todo.id}/dependencies`);
      const depsData = await depsResponse.json();
      setDependencies(depsData);

      // Update available todos
      const todosResponse = await fetch('http://localhost:3456/api/todos');
      const todosData = await todosResponse.json();
      const filtered = todosData.filter((t: Todo) =>
        t.id !== todo.id &&
        !depsData.some((d: Dependency) => d.depends_on_task_id === t.id)
      );
      setAvailableTodos(filtered);
    } catch (error) {
      console.error('Failed to remove dependency:', error);
      message.error('Failed to remove dependency');
    }
  };

  const handleSave = async () => {
    if (!todo) return;

    try {
      setLoading(true);
      const values = await form.validateFields();

      const updates = {
        ...values,
        due_date: values.due_date ? values.due_date.toISOString() : null,
      };

      // Save the task first
      await onSave(todo.id, updates);

      // If this is a new task and we have pending dependencies, add them now
      if (todo.id === 0 && pendingDependencies.length > 0) {
        // Get the newly created task ID from the tree
        const todosResponse = await fetch('http://localhost:3456/api/todos');
        const todosData = await todosResponse.json();
        // Find the most recently created task (highest ID)
        const newTask = todosData.reduce((max: Todo, t: Todo) => t.id > max.id ? t : max, { id: 0 } as Todo);

        // Add all pending dependencies
        for (const depId of pendingDependencies) {
          try {
            await fetch('http://localhost:3456/api/dependencies', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                task_id: newTask.id,
                depends_on_task_id: depId,
                dependency_type: 'blocks'
              })
            });
          } catch (error) {
            console.error('Failed to add dependency:', error);
          }
        }
      }

      onClose();
    } catch (error) {
      console.error('Failed to save todo:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!todo || todo.id === 0) {
      // Can't delete a new task that hasn't been saved yet
      message.warning('Cannot delete unsaved task');
      return;
    }

    try {
      setLoading(true);
      console.log('TaskDetailsModal: Calling onDelete for todo id:', todo.id);
      await onDelete(todo.id);
      console.log('TaskDetailsModal: Delete successful, closing modal');
      onClose();
    } catch (error) {
      console.error('TaskDetailsModal: Failed to delete todo:', error);
      message.error('Failed to delete todo');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      title="Task Details"
      open={visible}
      onCancel={onClose}
      width={700}
      footer={[
        <Button key="delete" danger onClick={handleDelete} disabled={loading || (todo && todo.id === 0)}>
          Delete
        </Button>,
        <Button key="cancel" onClick={onClose} disabled={loading}>
          Cancel
        </Button>,
        <Button key="save" type="primary" onClick={handleSave} loading={loading}>
          Save
        </Button>,
      ]}
    >
      <Form
        form={form}
        layout="vertical"
        style={{ marginTop: 20 }}
      >
        <Form.Item
          name="title"
          label="Title"
          rules={[{ required: true, message: 'Please enter a title' }]}
        >
          <Input placeholder="Task title" />
        </Form.Item>

        <Form.Item
          name="description"
          label="Description"
        >
          <Input placeholder="Brief description" />
        </Form.Item>

        <Form.Item
          name="details"
          label="Details"
        >
          <TextArea
            rows={4}
            placeholder="Detailed information about this task"
          />
        </Form.Item>

        {/* Metadata Grid - Consistent 3-column layout */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '16px', marginBottom: 16 }}>
          <Form.Item
            name="category_id"
            label="Category"
            style={{ marginBottom: 0 }}
          >
            <Select placeholder="Select category" style={{ width: '100%' }}>
              {categories.map(cat => (
                <Option key={cat.id} value={cat.id}>
                  {cat.icon} {cat.name}
                </Option>
              ))}
            </Select>
          </Form.Item>

          <Form.Item
            name="status"
            label="Status"
            style={{ marginBottom: 0 }}
          >
            <Select style={{ width: '100%' }}>
              <Option value="pending">Pending</Option>
              <Option value="in_progress">In Progress</Option>
              <Option value="completed">Completed</Option>
              <Option value="hidden">Hidden</Option>
            </Select>
          </Form.Item>

          <Form.Item
            name="priority"
            label="Priority (0-10)"
            style={{ marginBottom: 0 }}
          >
            <InputNumber min={0} max={10} style={{ width: '100%' }} />
          </Form.Item>
        </div>

        <Form.Item
          name="due_date"
          label="Due Date"
        >
          <DatePicker showTime style={{ width: '100%' }} />
        </Form.Item>

        {/* Dependencies Section */}
        {todo && (
          <>
            <Divider orientation="left">
              <Space>
                <LinkOutlined />
                <span>Dependencies</span>
              </Space>
            </Divider>

            {/* Tasks this task depends on */}
            <div style={{ marginBottom: 16 }}>
              <Text strong style={{ display: 'block', marginBottom: 8 }}>
                Depends On (must complete these first):
              </Text>

              {todo.id === 0 ? (
                // Show pending dependencies for new tasks
                <>
                  {pendingDependencies.length === 0 ? (
                    <Text type="secondary" style={{ fontSize: 12 }}>No dependencies</Text>
                  ) : (
                    <List
                      size="small"
                      dataSource={pendingDependencies}
                      renderItem={(depId) => {
                        const task = availableTodos.find(t => t.id === depId);
                        if (!task) return null;
                        return (
                          <List.Item
                            actions={[
                              <Button
                                key="remove"
                                type="text"
                                danger
                                size="small"
                                icon={<DeleteOutlined />}
                                onClick={() => handleRemovePendingDependency(depId)}
                              />
                            ]}
                            style={{ padding: '4px 0' }}
                          >
                            <Space>
                              {task.status === 'completed' ? (
                                <CheckCircleOutlined style={{ color: '#52c41a' }} />
                              ) : (
                                <ClockCircleOutlined style={{ color: '#faad14' }} />
                              )}
                              <Text>{task.title}</Text>
                              <Tag color={task.status === 'completed' ? 'success' : 'warning'}>
                                {task.status}
                              </Tag>
                            </Space>
                          </List.Item>
                        );
                      }}
                    />
                  )}
                </>
              ) : (
                // Show actual dependencies for existing tasks
                <>
                  {dependencies.length === 0 ? (
                    <Text type="secondary" style={{ fontSize: 12 }}>No dependencies</Text>
                  ) : (
                    <List
                      size="small"
                      dataSource={dependencies}
                      renderItem={(dep) => (
                        <List.Item
                          actions={[
                            <Button
                              key="remove"
                              type="text"
                              danger
                              size="small"
                              icon={<DeleteOutlined />}
                              onClick={() => handleRemoveDependency(dep.id)}
                            />
                          ]}
                          style={{ padding: '4px 0' }}
                        >
                          <Space>
                            {dep.task.status === 'completed' ? (
                              <CheckCircleOutlined style={{ color: '#52c41a' }} />
                            ) : (
                              <ClockCircleOutlined style={{ color: '#faad14' }} />
                            )}
                            <Text>{dep.task.title}</Text>
                            <Tag color={dep.task.status === 'completed' ? 'success' : 'warning'}>
                              {dep.task.status}
                            </Tag>
                          </Space>
                        </List.Item>
                      )}
                    />
                  )}
                </>
              )}

              {/* Add dependency dropdown */}
              {availableTodos.length > 0 && (
                <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
                  <Select
                    placeholder="Add dependency..."
                    style={{ flex: 1 }}
                    value={selectedDependency}
                    onChange={setSelectedDependency}
                    showSearch
                    optionFilterProp="children"
                  >
                    {availableTodos
                      .filter(t => todo.id === 0 ? !pendingDependencies.includes(t.id) : true)
                      .map((t) => (
                        <Option key={t.id} value={t.id}>
                          {t.title}
                        </Option>
                      ))}
                  </Select>
                  <Button
                    type="primary"
                    onClick={handleAddDependency}
                    disabled={!selectedDependency}
                  >
                    Add
                  </Button>
                </div>
              )}
            </div>

            {/* Tasks that depend on this task - only show for existing tasks */}
            {todo.id !== 0 && dependents.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <Text strong style={{ display: 'block', marginBottom: 8 }}>
                  Blocks These Tasks:
                </Text>
                <List
                  size="small"
                  dataSource={dependents}
                  renderItem={(dep) => (
                    <List.Item style={{ padding: '4px 0' }}>
                      <Space>
                        {dep.task.status === 'completed' ? (
                          <CheckCircleOutlined style={{ color: '#52c41a' }} />
                        ) : (
                          <ClockCircleOutlined style={{ color: '#faad14' }} />
                        )}
                        <Text>{dep.task.title}</Text>
                        <Tag color={dep.task.status === 'completed' ? 'success' : 'warning'}>
                          {dep.task.status}
                        </Tag>
                      </Space>
                    </List.Item>
                  )}
                />
              </div>
            )}
          </>
        )}

        {todo && (
          <div style={{ marginTop: 20, padding: 10, background: '#f5f5f5', borderRadius: 4 }}>
            <p style={{ margin: 0, fontSize: 12, color: '#666' }}>
              <strong>Created:</strong> {new Date(todo.created_at).toLocaleString()}
            </p>
            {todo.completed_at && (
              <p style={{ margin: 0, fontSize: 12, color: '#666' }}>
                <strong>Completed:</strong> {new Date(todo.completed_at).toLocaleString()}
              </p>
            )}
          </div>
        )}
      </Form>
    </Modal>
  );
};

export default TaskDetailsModal;
