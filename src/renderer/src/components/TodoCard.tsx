import React, { useState, useEffect } from 'react';
import { Card, Tag, Button, Space, Tooltip } from 'antd';
import { CheckOutlined, EyeOutlined, DownOutlined, RightOutlined, LinkOutlined, LockOutlined, PlusCircleOutlined, CloudSyncOutlined } from '@ant-design/icons';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import dayjs from 'dayjs';
import '../styles/TodoCard.css';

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
  children?: Todo[];
}

export interface Category {
  id: number;
  name: string;
  color: string;
  icon: string;
}

interface TodoCardProps {
  todo: Todo;
  category?: Category;
  onView: (todo: Todo) => void;
  onComplete: (todo: Todo) => void;
  onAddToPlate?: (todoId: number) => void;
  level?: number;
  isHighlighted?: boolean;
  isSynced?: boolean;
}

const TodoCard: React.FC<TodoCardProps> = ({
  todo,
  category,
  onView,
  onComplete,
  onAddToPlate,
  level = 0,
  isHighlighted = false,
  isSynced = false
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [dependencyCount, setDependencyCount] = useState(0);
  const [dependentCount, setDependentCount] = useState(0);
  const [hasIncompleteDeps, setHasIncompleteDeps] = useState(false);

  const hasChildren = todo.children && todo.children.length > 0;

  // Make the card draggable
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `todo-${todo.id}`,
    data: { todoId: todo.id, type: 'todo' }
  });

  const style = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.5 : 1,
    cursor: isDragging ? 'grabbing' : 'grab',
    transition: isDragging ? 'none' : undefined
  };

  // Fetch dependency information
  useEffect(() => {
    const fetchDependencies = async () => {
      try {
        // Get dependencies (tasks this depends on)
        const depsResponse = await fetch(`http://localhost:3456/api/todos/${todo.id}/dependencies`);
        const depsData = await depsResponse.json();
        setDependencyCount(depsData.length);

        // Check if any dependencies are incomplete
        const incomplete = depsData.some((dep: any) => dep.task.status !== 'completed');
        setHasIncompleteDeps(incomplete);

        // Get dependents (tasks that depend on this)
        const dependentsResponse = await fetch(`http://localhost:3456/api/todos/${todo.id}/dependents`);
        const dependentsData = await dependentsResponse.json();
        setDependentCount(dependentsData.length);
      } catch (error) {
        console.error('Failed to fetch dependencies:', error);
      }
    };

    fetchDependencies();
  }, [todo.id]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return 'green';
      case 'in_progress': return 'blue';
      case 'pending': return 'orange';
      case 'hidden': return 'gray';
      default: return 'default';
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'in_progress': return 'In Progress';
      case 'completed': return 'Completed';
      case 'pending': return 'Pending';
      case 'hidden': return 'Hidden';
      default: return status;
    }
  };

  const getPriorityColor = (priority: number) => {
    if (priority >= 7) return 'red';
    if (priority >= 4) return 'orange';
    if (priority > 0) return 'blue';
    return 'default';
  };

  const formatDueDate = (dueDate?: string) => {
    if (!dueDate) return 'Not set';
    const date = dayjs(dueDate);
    const now = dayjs();

    if (date.isBefore(now, 'day')) {
      return <span className="overdue">{date.format('MMM D, h:mm A')}</span>;
    }
    if (date.isSame(now, 'day')) {
      return <span className="today">Today, {date.format('h:mm A')}</span>;
    }
    return date.format('MMM D, h:mm A');
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={`todo-card-wrapper level-${level} ${isDragging ? 'todo-card-wrapper-dragging' : ''}`}
    >
      <Card
        className={`todo-card ${todo.status === 'completed' ? 'completed' : ''}`}
        hoverable
        style={isHighlighted ? {
          border: '2px solid #1890ff',
          boxShadow: '0 4px 12px rgba(24, 144, 255, 0.3)',
          transition: 'all 0.3s ease'
        } : undefined}
      >
        {/* Header Row: Category Badge + Hover Actions */}
        <div className="todo-card-header">
          <div className="todo-card-category">
            {category && (
              <Tag color={category.color}>
                {category.icon} {category.name}
              </Tag>
            )}
          </div>
          <div className="todo-card-actions">
            <Space size="small">
              <Button
                size="small"
                icon={<EyeOutlined />}
                onClick={(e) => {
                  e.stopPropagation();
                  onView(todo);
                }}
                title="View Details"
              />
              {todo.status !== 'completed' && onAddToPlate && (
                <Tooltip title="Add to Today's Plate">
                  <Button
                    size="small"
                    icon={<PlusCircleOutlined />}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddToPlate(todo.id);
                    }}
                  />
                </Tooltip>
              )}
              {todo.status !== 'completed' && (
                <Button
                  size="small"
                  type="primary"
                  icon={<CheckOutlined />}
                  onClick={(e) => {
                    e.stopPropagation();
                    onComplete(todo);
                  }}
                  title="Complete"
                />
              )}
            </Space>
          </div>
        </div>

        {/* Title */}
        <div className="todo-card-title" onClick={() => onView(todo)}>
          {todo.title}
        </div>

        {/* Description */}
        {todo.description && (
          <div className="todo-card-description">
            {todo.description}
          </div>
        )}

        {/* Metadata Grid */}
        <div className="todo-card-metadata">
          <div className="metadata-item">
            <span className="metadata-label">Due:</span>
            <span className="metadata-value">{formatDueDate(todo.due_date)}</span>
          </div>

          <div className="metadata-item">
            <span className="metadata-label">Priority:</span>
            <span className="metadata-value">
              <Tag color={getPriorityColor(todo.priority)} style={{ margin: 0 }}>
                {todo.priority || 0}
              </Tag>
            </span>
          </div>

          <div className="metadata-item">
            <span className="metadata-label">Status:</span>
            <span className="metadata-value">
              <Tag color={getStatusColor(todo.status)} style={{ margin: 0 }}>
                {getStatusLabel(todo.status)}
              </Tag>
            </span>
          </div>

          {hasChildren && (
            <div className="metadata-item">
              <span className="metadata-label">Subtasks:</span>
              <span className="metadata-value">
                <Tag color="purple" style={{ margin: 0 }}>
                  {todo.children!.length}
                </Tag>
              </span>
            </div>
          )}

          {dependencyCount > 0 && (
            <div className="metadata-item">
              <span className="metadata-label">Depends On:</span>
              <span className="metadata-value">
                <Tooltip title={hasIncompleteDeps ? 'Has incomplete dependencies - cannot complete until they are done' : 'All dependencies completed'}>
                  <Tag color={hasIncompleteDeps ? 'warning' : 'cyan'} icon={hasIncompleteDeps ? <LockOutlined /> : <LinkOutlined />} style={{ margin: 0 }}>
                    {dependencyCount}
                  </Tag>
                </Tooltip>
              </span>
            </div>
          )}

          {dependentCount > 0 && (
            <div className="metadata-item">
              <span className="metadata-label">Blocks:</span>
              <span className="metadata-value">
                <Tooltip title={`${dependentCount} task${dependentCount !== 1 ? 's' : ''} depend${dependentCount === 1 ? 's' : ''} on this`}>
                  <Tag color="geekblue" icon={<LinkOutlined />} style={{ margin: 0 }}>
                    {dependentCount}
                  </Tag>
                </Tooltip>
              </span>
            </div>
          )}

          {isSynced && (
            <div className="metadata-item">
              <span className="metadata-label">Sync:</span>
              <span className="metadata-value">
                <Tooltip title="Synced with Google Calendar">
                  <Tag color="blue" icon={<CloudSyncOutlined />} style={{ margin: 0, fontSize: '11px' }}>
                    Synced
                  </Tag>
                </Tooltip>
              </span>
            </div>
          )}
        </div>

        {/* Children Expandable Section */}
        {hasChildren && (
          <div className="todo-card-children-section">
            <Button
              type="text"
              size="small"
              icon={isExpanded ? <DownOutlined /> : <RightOutlined />}
              onClick={() => setIsExpanded(!isExpanded)}
              className="expand-button"
            >
              {isExpanded ? 'Hide' : 'Show'} {todo.children!.length} subtask{todo.children!.length !== 1 ? 's' : ''}
            </Button>
          </div>
        )}
      </Card>

      {/* Render Children */}
      {hasChildren && isExpanded && (
        <div className="todo-card-children">
          {todo.children!.map(child => (
            <TodoCard
              key={child.id}
              todo={child}
              isSynced={false}
              category={category}
              onView={onView}
              onComplete={onComplete}
              onAddToPlate={onAddToPlate}
              level={level + 1}
              isHighlighted={false}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default TodoCard;
