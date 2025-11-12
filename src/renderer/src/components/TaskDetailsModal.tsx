import React, { useState, useEffect, useRef } from 'react';
import { Modal, Form, Input, Select, DatePicker, InputNumber, Button, Space, List, Tag, Typography, Divider, message, Tooltip, Card } from 'antd';
import { LinkOutlined, DeleteOutlined, CheckCircleOutlined, ClockCircleOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { ReferenceAutocomplete } from './ReferenceAutocomplete';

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
  google_sync_type?: 'task' | 'event' | 'both' | 'none';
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

interface CrossReferenceRendererProps {
  content: string;
  onTodoClick: (id: string) => void;
  onNoteClick: (id: string) => void;
}

function CrossReferenceRenderer({ content, onTodoClick, onNoteClick }: CrossReferenceRendererProps) {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;

  // Find all references:
  // - @t123 or #123 for todos
  // - @n:note-path for notes (with prefix)
  // - @filename.txt for notes (without prefix, must have file extension)
  const todoNumRegex = /@t(\d+)/g;
  const todoHashRegex = /#(\d+)/g;
  const noteWithPrefixRegex = /@n:([\w\-/.]+)/g;
  const noteWithoutPrefixRegex = /@([\w\-/.]+\.\w+)/g; // Must have a file extension

  const matches: Array<{ type: 'todo' | 'note'; id: string; index: number; length: number; displayText: string }> = [];

  // Match all patterns and collect matches
  let match;

  // Match @t123 format
  while ((match = todoNumRegex.exec(content)) !== null) {
    matches.push({
      type: 'todo',
      id: match[1],
      index: match.index,
      length: match[0].length,
      displayText: match[0]
    });
  }

  // Match #123 format
  while ((match = todoHashRegex.exec(content)) !== null) {
    matches.push({
      type: 'todo',
      id: match[1],
      index: match.index,
      length: match[0].length,
      displayText: match[0]
    });
  }

  // Match @n:note-path format
  while ((match = noteWithPrefixRegex.exec(content)) !== null) {
    matches.push({
      type: 'note',
      id: match[1],
      index: match.index,
      length: match[0].length,
      displayText: match[0]
    });
  }

  // Match @filename.txt format (only if not already matched by other patterns)
  while ((match = noteWithoutPrefixRegex.exec(content)) !== null) {
    // Skip if this is part of @n: pattern (already matched)
    const textBefore = content.substring(Math.max(0, match.index - 3), match.index);
    if (!textBefore.endsWith('@n:') && !textBefore.endsWith('@t')) {
      matches.push({
        type: 'note',
        id: match[1],
        index: match.index,
        length: match[0].length,
        displayText: match[0]
      });
    }
  }

  // Sort by index and remove overlapping matches (prefer longer matches)
  matches.sort((a, b) => {
    if (a.index !== b.index) return a.index - b.index;
    return b.length - a.length;
  });

  // Remove overlapping matches
  const filteredMatches = [];
  for (const m of matches) {
    const overlaps = filteredMatches.some(existing =>
      (m.index >= existing.index && m.index < existing.index + existing.length) ||
      (existing.index >= m.index && existing.index < m.index + m.length)
    );
    if (!overlaps) {
      filteredMatches.push(m);
    }
  }

  // Build the text with clickable links
  filteredMatches.forEach((m, i) => {
    // Add text before this match
    if (m.index > lastIndex) {
      parts.push(content.substring(lastIndex, m.index));
    }

    // Add the clickable link
    parts.push(
      <a
        key={`ref-${i}`}
        href="#"
        onClick={(e) => {
          e.preventDefault();
          if (m.type === 'todo') {
            onTodoClick(m.id);
          } else {
            onNoteClick(m.id);
          }
        }}
        style={{
          color: m.type === 'todo' ? '#1890ff' : '#52c41a',
          textDecoration: 'underline',
          cursor: 'pointer',
          fontWeight: 500
        }}
      >
        {m.displayText}
      </a>
    );

    lastIndex = m.index + m.length;
  });

  // Add remaining text
  if (lastIndex < content.length) {
    parts.push(content.substring(lastIndex));
  }

  return <>{parts}</>;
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
  const [autocompleteState, setAutocompleteState] = useState<{
    visible: boolean;
    type: 'todo' | 'note' | null;
    query: string;
    position: { top: number; left: number };
  }>({
    visible: false,
    type: null,
    query: '',
    position: { top: 0, left: 0 }
  });
  const [detailsValue, setDetailsValue] = useState('');
  const [dueDateValue, setDueDateValue] = useState<dayjs.Dayjs | null>(null);
  const detailsTextAreaRef = useRef<any>(null);
  const [referencedNote, setReferencedNote] = useState<{ id: string; title: string; content: string } | null>(null);
  const [referencedTodo, setReferencedTodo] = useState<Todo | null>(null);
  const [referenceModalVisible, setReferenceModalVisible] = useState<'note' | 'todo' | null>(null);

  // Handle keyboard shortcuts
  useEffect(() => {
    if (!visible) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't interfere with autocomplete
      if (autocompleteState.visible) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        handleSave();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, autocompleteState.visible]);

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
          google_sync_type: 'task',
        });

        // Initialize detailsValue and dueDateValue for new task
        setDetailsValue('');
        setDueDateValue(null);

        // Reset pending dependencies for new task
        setPendingDependencies([]);
      } else {
        // Existing todo - use its values
        const dueDate = todo.due_date ? dayjs(todo.due_date) : null;
        form.setFieldsValue({
          title: todo.title,
          description: todo.description,
          details: todo.details,
          category_id: todo.category_id,
          status: todo.status,
          priority: todo.priority,
          due_date: dueDate,
          google_sync_type: todo.google_sync_type || 'task',
        });

        // Initialize detailsValue and dueDateValue for existing task
        setDetailsValue(todo.details || '');
        setDueDateValue(dueDate);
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

  const handleDetailsChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    setDetailsValue(value);
    form.setFieldValue('details', value);

    // Check for @t or @n: at cursor position
    const cursorPos = e.target.selectionStart;
    const textBeforeCursor = value.substring(0, cursorPos);

    // Match @t123 or @n:note-path
    const todoMatch = textBeforeCursor.match(/@t(\d*)$/);
    const noteMatch = textBeforeCursor.match(/@n:([\w-/.]*)$/);

    if (todoMatch) {
      const rect = e.target.getBoundingClientRect();
      setAutocompleteState({
        visible: true,
        type: 'todo',
        query: todoMatch[1],
        position: {
          top: rect.top + rect.height,
          left: rect.left
        }
      });
    } else if (noteMatch) {
      const rect = e.target.getBoundingClientRect();
      setAutocompleteState({
        visible: true,
        type: 'note',
        query: noteMatch[1],
        position: {
          top: rect.top + rect.height,
          left: rect.left
        }
      });
    } else {
      setAutocompleteState(prev => ({ ...prev, visible: false }));
    }
  };

  const handleAutocompleteSelect = (reference: string) => {
    // Insert reference at cursor position
    const textarea = detailsTextAreaRef.current?.resizableTextArea?.textArea;
    if (textarea) {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;

      // Find the start of the current reference pattern
      const textBefore = detailsValue.substring(0, start);
      const matchStart = autocompleteState.type === 'todo'
        ? textBefore.lastIndexOf('@t')
        : textBefore.lastIndexOf('@n:');

      const newContent =
        detailsValue.substring(0, matchStart) +
        reference +
        ' ' +
        detailsValue.substring(end);

      setDetailsValue(newContent);
      form.setFieldValue('details', newContent);
      setAutocompleteState(prev => ({ ...prev, visible: false }));

      // Set cursor after inserted reference
      setTimeout(() => {
        const newPos = matchStart + reference.length + 1;
        textarea.selectionStart = textarea.selectionEnd = newPos;
        textarea.focus();
      }, 0);
    }
  };

  const handleTodoClick = async (id: string) => {
    try {
      const response = await fetch(`http://localhost:3456/api/todos/${id}`);
      if (!response.ok) {
        message.error(`Task #${id} not found`);
        return;
      }
      const todoData = await response.json();
      setReferencedTodo(todoData);
      setReferenceModalVisible('todo');
    } catch (error) {
      console.error('Failed to fetch referenced todo:', error);
      message.error('Failed to load referenced task');
    }
  };

  const handleNoteClick = async (id: string) => {
    try {
      console.log('TaskDetailsModal: Fetching note with ID:', id);
      const url = `http://localhost:3456/api/notes/${encodeURIComponent(id)}`;
      console.log('TaskDetailsModal: Fetch URL:', url);

      const response = await fetch(url);
      if (!response.ok) {
        const errorText = await response.text();
        console.error('TaskDetailsModal: Note fetch failed:', response.status, errorText);
        message.error({
          content: (
            <div>
              <div>Note "{id}" not found</div>
              <div style={{ fontSize: '12px', marginTop: '4px', opacity: 0.8 }}>
                Tip: Use @n: with autocomplete to get the correct note ID
              </div>
            </div>
          ),
          duration: 5
        });
        return;
      }
      const noteData = await response.json();
      console.log('TaskDetailsModal: Note loaded:', noteData.title);
      setReferencedNote(noteData);
      setReferenceModalVisible('note');
    } catch (error) {
      console.error('TaskDetailsModal: Failed to fetch referenced note:', error);
      message.error('Failed to load referenced note');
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
          label={
            <Space size={8}>
              <span>Details</span>
              <Tooltip
                title={
                  <div>
                    <strong>Cross-Reference Syntax:</strong>
                    <br />
                    • <code>@t123</code> or <code>#123</code> - Link to a task
                    <br />
                    • <code>@n:note-path</code> or <code>@filename.txt</code> - Link to a note
                    <br />
                    <br />
                    <em>Type @t or @n: to see autocomplete suggestions</em>
                  </div>
                }
                placement="right"
              >
                <QuestionCircleOutlined style={{ color: '#1890ff', cursor: 'help', fontSize: '14px' }} />
              </Tooltip>
            </Space>
          }
        >
          <TextArea
            ref={detailsTextAreaRef}
            rows={4}
            placeholder="Detailed information about this task"
            value={detailsValue}
            onChange={handleDetailsChange}
          />
        </Form.Item>

        {/* Cross-reference preview */}
        {detailsValue && detailsValue.trim() && (
          <Card
            size="small"
            title={<Text type="secondary" style={{ fontSize: '12px' }}>Preview with Cross-References</Text>}
            style={{ marginBottom: 16, backgroundColor: '#fafafa' }}
            bodyStyle={{ padding: '12px' }}
          >
            <div style={{ whiteSpace: 'pre-wrap', fontSize: '14px', lineHeight: '1.6' }}>
              <CrossReferenceRenderer
                content={detailsValue}
                onTodoClick={handleTodoClick}
                onNoteClick={handleNoteClick}
              />
            </div>
          </Card>
        )}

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
          <Space direction="vertical" style={{ width: '100%' }} size={8}>
            <Space wrap size={[8, 8]}>
              <Button
                size="small"
                onClick={() => {
                  const tomorrow = dayjs().add(1, 'day').startOf('day');
                  setDueDateValue(tomorrow);
                  form.setFieldsValue({ due_date: tomorrow });
                }}
              >
                Tomorrow
              </Button>
              <Button
                size="small"
                onClick={() => {
                  // Friday at noon of current week
                  const friday = dayjs().day(5).hour(12).minute(0).second(0);
                  // If it's already past Friday, go to next Friday
                  const endOfWeek = friday.isBefore(dayjs()) ? friday.add(1, 'week') : friday;
                  setDueDateValue(endOfWeek);
                  form.setFieldsValue({ due_date: endOfWeek });
                }}
              >
                End of Week
              </Button>
              <Button
                size="small"
                onClick={() => {
                  // Sunday at noon of current week
                  const sunday = dayjs().day(7).hour(12).minute(0).second(0);
                  // If it's already past Sunday, go to next Sunday
                  const endOfWeekend = sunday.isBefore(dayjs()) ? sunday.add(1, 'week') : sunday;
                  setDueDateValue(endOfWeekend);
                  form.setFieldsValue({ due_date: endOfWeekend });
                }}
              >
                End of Weekend
              </Button>
              <Button
                size="small"
                onClick={() => {
                  const endOfMonth = dayjs().endOf('month').hour(23).minute(59).second(0);
                  setDueDateValue(endOfMonth);
                  form.setFieldsValue({ due_date: endOfMonth });
                }}
              >
                End of Month
              </Button>
              <Button
                size="small"
                onClick={() => {
                  const inOneMonth = dayjs().add(1, 'month').startOf('day');
                  setDueDateValue(inOneMonth);
                  form.setFieldsValue({ due_date: inOneMonth });
                }}
              >
                In 1 Month
              </Button>
            </Space>
            <DatePicker
              showTime
              style={{ width: '100%' }}
              value={dueDateValue}
              onChange={(date) => {
                setDueDateValue(date);
                form.setFieldsValue({ due_date: date });
              }}
            />
          </Space>
        </Form.Item>

        <Form.Item
          name="google_sync_type"
          label={
            <Space size={4}>
              <span>Google Sync Type</span>
              <Tooltip title="Choose how this task syncs to Google: Task (Google Tasks), Event (Google Calendar), Both, or None (no sync)">
                <QuestionCircleOutlined style={{ cursor: 'help', color: '#999' }} />
              </Tooltip>
            </Space>
          }
        >
          <Select style={{ width: '100%' }}>
            <Option value="task">Task (Google Tasks)</Option>
            <Option value="event">Event (Google Calendar)</Option>
            <Option value="both">Both (Tasks & Calendar)</Option>
            <Option value="none">None (Don't Sync)</Option>
          </Select>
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

      <ReferenceAutocomplete
        visible={autocompleteState.visible}
        position={autocompleteState.position}
        type={autocompleteState.type || 'todo'}
        query={autocompleteState.query}
        onSelect={handleAutocompleteSelect}
        onClose={() => setAutocompleteState(prev => ({ ...prev, visible: false }))}
      />

      {/* Referenced Note Modal */}
      <Modal
        title={referencedNote?.title || 'Note'}
        open={referenceModalVisible === 'note'}
        onCancel={() => {
          setReferenceModalVisible(null);
          setReferencedNote(null);
        }}
        footer={[
          <Button
            key="close"
            type="primary"
            onClick={() => {
              setReferenceModalVisible(null);
              setReferencedNote(null);
            }}
          >
            Close
          </Button>
        ]}
        width={800}
      >
        {referencedNote && (
          <div style={{ whiteSpace: 'pre-wrap', maxHeight: '60vh', overflow: 'auto', padding: '12px' }}>
            {referencedNote.content}
          </div>
        )}
      </Modal>

      {/* Referenced Todo Modal */}
      <Modal
        title={`Task #${referencedTodo?.id}: ${referencedTodo?.title}`}
        open={referenceModalVisible === 'todo'}
        onCancel={() => {
          setReferenceModalVisible(null);
          setReferencedTodo(null);
        }}
        footer={[
          <Button
            key="close"
            type="primary"
            onClick={() => {
              setReferenceModalVisible(null);
              setReferencedTodo(null);
            }}
          >
            Close
          </Button>
        ]}
        width={600}
      >
        {referencedTodo && (
          <div style={{ padding: '12px' }}>
            {referencedTodo.description && (
              <div style={{ marginBottom: 16 }}>
                <Text strong>Description:</Text>
                <div>{referencedTodo.description}</div>
              </div>
            )}
            {referencedTodo.details && (
              <div style={{ marginBottom: 16 }}>
                <Text strong>Details:</Text>
                <div style={{ whiteSpace: 'pre-wrap', marginTop: 8 }}>
                  <CrossReferenceRenderer
                    content={referencedTodo.details}
                    onTodoClick={handleTodoClick}
                    onNoteClick={handleNoteClick}
                  />
                </div>
              </div>
            )}
            <div style={{ marginBottom: 8 }}>
              <Text strong>Status: </Text>
              <Tag color={
                referencedTodo.status === 'completed' ? 'success' :
                referencedTodo.status === 'in_progress' ? 'processing' :
                referencedTodo.status === 'hidden' ? 'default' : 'warning'
              }>
                {referencedTodo.status}
              </Tag>
            </div>
            <div style={{ marginBottom: 8 }}>
              <Text strong>Priority: </Text>
              <Text>{referencedTodo.priority}</Text>
            </div>
            {referencedTodo.due_date && (
              <div style={{ marginBottom: 8 }}>
                <Text strong>Due Date: </Text>
                <Text>{new Date(referencedTodo.due_date).toLocaleString()}</Text>
              </div>
            )}
          </div>
        )}
      </Modal>
    </Modal>
  );
};

export default TaskDetailsModal;
