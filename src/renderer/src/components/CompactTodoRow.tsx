import React, { useState } from 'react';
import { Tag, Button, Space, Tooltip } from 'antd';
import { CheckOutlined, EyeOutlined, PlusCircleOutlined, CloudSyncOutlined } from '@ant-design/icons';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import dayjs from 'dayjs';
import './CompactTodoRow.css';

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

interface CompactTodoRowProps {
  todo: Todo;
  category?: Category;
  onView: (todo: Todo) => void;
  onComplete: (todo: Todo) => void;
  onAddToPlate?: (todoId: number) => void;
  level?: number;
  isHighlighted?: boolean;
  isSynced?: boolean;
}

const CompactTodoRow: React.FC<CompactTodoRowProps> = ({
  todo,
  category,
  onView,
  onComplete,
  onAddToPlate,
  level = 0,
  isHighlighted = false,
  isSynced = false
}) => {
  const [isHovered, setIsHovered] = useState(false);

  // Make the row draggable
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `todo-${todo.id}`,
    data: { todoId: todo.id, type: 'todo' }
  });

  const dragStyle = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.5 : 1,
    cursor: isDragging ? 'grabbing' : 'grab',
    transition: isDragging ? 'none' : undefined
  };

  const getPriorityColor = (priority: number) => {
    if (priority >= 7) return 'red';
    if (priority >= 4) return 'orange';
    if (priority >= 1) return 'blue';
    return 'default';
  };

  const formatDueDate = (dueDate?: string) => {
    if (!dueDate) return null;
    const date = dayjs(dueDate);
    const now = dayjs();
    const isOverdue = date.isBefore(now) && todo.status !== 'completed';

    // Check if the time is not midnight (00:00:00)
    const hasSpecificTime = date.hour() !== 0 || date.minute() !== 0 || date.second() !== 0;

    // Format with time if it's not midnight
    const formattedDate = hasSpecificTime
      ? date.format('MMM D, YYYY h:mm A')
      : date.format('MMM D, YYYY');

    return (
      <span className={isOverdue ? 'due-date-overdue' : 'due-date'}>
        {formattedDate}
      </span>
    );
  };

  const getStatusColor = () => {
    switch (todo.status) {
      case 'completed':
        return '#52c41a';
      case 'in_progress':
        return '#1890ff';
      case 'pending':
        return '#faad14';
      default:
        return '#d9d9d9';
    }
  };

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={`compact-todo-row ${isHovered ? 'compact-todo-row-hovered' : ''} ${isDragging ? 'compact-todo-row-dragging' : ''}`}
      style={{
        ...dragStyle,
        marginLeft: level * 24,
        borderLeft: `3px solid ${getStatusColor()}`,
        ...(isHighlighted ? {
          border: '2px solid #1890ff',
          boxShadow: '0 4px 12px rgba(24, 144, 255, 0.3)',
          transition: 'all 0.3s ease'
        } : {})
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Main compact content */}
      <div className="compact-row-main">
        {/* Category badge (small) */}
        {category && (
          <span className="compact-category-badge" style={{ backgroundColor: category.color }}>
            {category.icon}
          </span>
        )}

        {/* Title */}
        <span className="compact-title">{todo.title}</span>

        {/* Metadata: Due Date + Priority */}
        <div className="compact-metadata">
          {todo.due_date && (
            <span className="compact-due-date">
              {formatDueDate(todo.due_date)}
            </span>
          )}

          <Tag
            color={getPriorityColor(todo.priority)}
            className="compact-priority-tag"
          >
            P{todo.priority || 0}
          </Tag>

          {isSynced && (
            <Tooltip title="Synced with Google Calendar">
              <CloudSyncOutlined style={{ color: '#1890ff', fontSize: '14px', marginLeft: '8px' }} />
            </Tooltip>
          )}
        </div>

        {/* Actions (visible on hover) */}
        <div className="compact-actions">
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
              <Button
                size="small"
                icon={<PlusCircleOutlined />}
                onClick={(e) => {
                  e.stopPropagation();
                  onAddToPlate(todo.id);
                }}
                title="Add to Today's Plate"
              />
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

      {/* Expanded content (shows on hover) */}
      {isHovered && (todo.description || todo.details) && (
        <div className="compact-row-expanded">
          {todo.description && (
            <p className="compact-description">{todo.description}</p>
          )}
          {todo.details && (
            <p className="compact-details">{todo.details}</p>
          )}
        </div>
      )}

      {/* Children */}
      {todo.children && todo.children.length > 0 && (
        <div className="compact-children">
          {todo.children.map(child => (
            <CompactTodoRow
              key={child.id}
              todo={child}
              category={category}
              onView={onView}
              onComplete={onComplete}
              onAddToPlate={onAddToPlate}
              level={level + 1}
              isHighlighted={false}
              isSynced={false}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default CompactTodoRow;
