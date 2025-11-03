import React, { useState } from 'react';
import { Card, Tag, Space, Button, Tooltip } from 'antd';
import { EyeOutlined, ClockCircleOutlined, FlagOutlined, DeleteOutlined, CheckOutlined, PlusCircleOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

interface Todo {
  id: number;
  title: string;
  description?: string;
  status: 'pending' | 'in_progress' | 'completed' | 'hidden';
  priority: number;
  due_date?: string;
  category_id?: number;
}

interface Category {
  id: number;
  name: string;
  color: string;
  icon: string;
}

interface ChatTodoCardProps {
  todo: Todo;
  category?: Category;
  onView: (todo: Todo) => void;
  onDelete?: (id: number) => void;
  onComplete?: (id: number) => void;
  onAddToPlate?: (id: number) => void;
}

const ChatTodoCard: React.FC<ChatTodoCardProps> = ({ todo, category, onView, onDelete, onComplete, onAddToPlate }) => {
  const [isHovered, setIsHovered] = useState(false);

  const getPriorityColor = (priority: number) => {
    if (priority >= 7) return '#ff4d4f';
    if (priority >= 4) return '#faad14';
    if (priority > 0) return '#1890ff';
    return '#d9d9d9';
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return 'success';
      case 'in_progress': return 'processing';
      case 'pending': return 'default';
      default: return 'default';
    }
  };

  const isOverdue = todo.due_date && dayjs(todo.due_date).isBefore(dayjs());

  return (
    <Card
      size="small"
      hoverable
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{
        marginBottom: 8,
        border: isOverdue ? '1px solid #ff4d4f' : '1px solid #d9d9d9',
        background: isHovered ? '#fafafa' : '#fff',
        transition: 'all 0.3s'
      }}
      bodyStyle={{ padding: '12px' }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span style={{
              fontSize: 14,
              fontWeight: 500,
              textDecoration: todo.status === 'completed' ? 'line-through' : 'none',
              color: todo.status === 'completed' ? '#8c8c8c' : '#000'
            }}>
              {todo.title}
            </span>
            {todo.priority > 0 && (
              <FlagOutlined style={{ color: getPriorityColor(todo.priority), fontSize: 12 }} />
            )}
          </div>

          {todo.description && (
            <div style={{ fontSize: 12, color: '#8c8c8c', marginBottom: 6 }}>
              {todo.description}
            </div>
          )}

          <Space size="small" wrap>
            {category && (
              <Tag color={category.color} style={{ margin: 0, fontSize: 11 }}>
                {category.icon} {category.name}
              </Tag>
            )}
            <Tag color={getStatusColor(todo.status)} style={{ margin: 0, fontSize: 11 }}>
              {todo.status.replace('_', ' ')}
            </Tag>
            {todo.priority > 0 && (
              <Tag color={getPriorityColor(todo.priority)} style={{ margin: 0, fontSize: 11 }}>
                Priority: {todo.priority}
              </Tag>
            )}
            {todo.due_date && (
              <Tag
                icon={<ClockCircleOutlined />}
                color={isOverdue ? 'error' : 'default'}
                style={{ margin: 0, fontSize: 11 }}
              >
                {dayjs(todo.due_date).fromNow()}
              </Tag>
            )}
          </Space>
        </div>

        {isHovered && (
          <div style={{ marginLeft: 8 }}>
            <Space size={4}>
              <Tooltip title="View Details">
                <Button
                  size="small"
                  icon={<EyeOutlined />}
                  onClick={() => onView(todo)}
                />
              </Tooltip>
              {onAddToPlate && todo.status !== 'completed' && (
                <Tooltip title="Add to Today's Plate">
                  <Button
                    size="small"
                    type="primary"
                    icon={<PlusCircleOutlined />}
                    onClick={() => onAddToPlate(todo.id)}
                  />
                </Tooltip>
              )}
              {onComplete && todo.status !== 'completed' && (
                <Tooltip title="Complete">
                  <Button
                    size="small"
                    type="primary"
                    style={{ background: '#52c41a', borderColor: '#52c41a' }}
                    icon={<CheckOutlined />}
                    onClick={() => onComplete(todo.id)}
                  />
                </Tooltip>
              )}
              {onDelete && (
                <Tooltip title="Delete">
                  <Button
                    size="small"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={() => onDelete(todo.id)}
                  />
                </Tooltip>
              )}
            </Space>
          </div>
        )}
      </div>
    </Card>
  );
};

export default ChatTodoCard;
