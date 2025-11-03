import React, { useState } from 'react';
import { Card, List, Typography, Button, Space, Tag, Empty, Badge, message } from 'antd';
import { CalendarOutlined, RightOutlined, PlusOutlined, DeleteOutlined, CheckOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useDroppable, useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import {
  useGetPlateTodosQuery,
  useRemoveFromPlateMutation,
  useCompleteTodoMutation,
  Todo
} from '../store/api';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

const { Text, Title } = Typography;

interface PlateWidgetProps {
  onAddTask?: (todo: Todo) => void;
}

// Draggable Plate Card Component
interface DraggablePlateCardProps {
  todo: Todo;
  onRemove: (id: number) => void;
  onComplete: (id: number) => void;
}

const DraggablePlateCard: React.FC<DraggablePlateCardProps> = ({ todo, onRemove, onComplete }) => {
  const [isHovered, setIsHovered] = useState(false);

  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `plate-todo-${todo.id}`,
    data: { todoId: todo.id, type: 'plate-todo' }
  });

  const style = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.5 : 1
  };

  const getPriorityColor = (priority: number) => {
    if (priority >= 9) return 'red';
    if (priority >= 6) return 'orange';
    if (priority >= 3) return 'blue';
    return 'default';
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <Card
        size="small"
        style={{
          cursor: isDragging ? 'grabbing' : 'grab',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative'
        }}
        bodyStyle={{ padding: '12px', flex: 1 }}
        {...attributes}
        {...listeners}
      >
        {isHovered && todo.status !== 'completed' && (
          <div style={{ position: 'absolute', top: '8px', right: '8px', zIndex: 10 }}>
            <Space size={4}>
              <Button
                size="small"
                type="primary"
                icon={<CheckOutlined />}
                onClick={(e) => {
                  e.stopPropagation();
                  onComplete(todo.id!);
                }}
                style={{ padding: '0 6px', height: '24px' }}
              />
              <Button
                size="small"
                danger
                icon={<DeleteOutlined />}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove(todo.id!);
                }}
                style={{ padding: '0 6px', height: '24px' }}
              />
            </Space>
          </div>
        )}
        <Space direction="vertical" size={4} style={{ width: '100%' }}>
          <Text
            strong
            ellipsis={{ tooltip: todo.title }}
            style={{ fontSize: '13px', display: 'block', paddingRight: isHovered ? '60px' : '0' }}
          >
            {todo.title}
          </Text>
          <Space size={4} wrap>
            <Tag color={getPriorityColor(todo.priority || 0)} style={{ fontSize: '11px', margin: 0 }}>
              P{todo.priority || 0}
            </Tag>
            {todo.due_date && (
              <Text type="secondary" style={{ fontSize: '11px' }}>
                <CalendarOutlined /> {dayjs(todo.due_date).fromNow()}
              </Text>
            )}
          </Space>
        </Space>
      </Card>
    </div>
  );
};

const PlateWidget: React.FC<PlateWidgetProps> = ({ onAddTask }) => {
  const navigate = useNavigate();
  const { data: plateTodos = [], isLoading: loading } = useGetPlateTodosQuery();
  const [removeFromPlate] = useRemoveFromPlateMutation();
  const [completeTodo] = useCompleteTodoMutation();
  const plateCount = plateTodos.length;

  const { setNodeRef, isOver } = useDroppable({
    id: 'plate-widget-drop-zone'
  });

  // Trash zone droppable
  const { setNodeRef: setTrashRef, isOver: isOverTrash } = useDroppable({
    id: 'plate-trash-zone'
  });

  const handleRemove = async (id: number) => {
    try {
      await removeFromPlate(id).unwrap();
      message.success('Task removed from plate');
    } catch (error) {
      message.error('Failed to remove task');
    }
  };

  const handleComplete = async (id: number) => {
    try {
      await completeTodo(id).unwrap();
      message.success('Task completed');
    } catch (error) {
      message.error('Failed to complete task');
    }
  };

  return (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
      <Card
        ref={setNodeRef}
        style={{
          flex: 1,
          marginBottom: '16px',
          border: isOver ? '2px dashed #1890ff' : undefined,
          backgroundColor: isOver ? '#e6f7ff' : undefined
        }}
        title={
        <Space>
          <Title level={5} style={{ margin: 0 }}>
            Today's Plate
          </Title>
          <Badge count={plateCount} style={{ backgroundColor: '#1890ff' }} />
        </Space>
      }
        extra={
          <Button
            type="link"
            icon={<RightOutlined />}
            onClick={() => navigate('/plate')}
          >
            View All
          </Button>
        }
        loading={loading}
      >
        {plateTodos.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="No tasks on your plate"
            style={{ padding: '20px 0' }}
          >
            <Text type="secondary" style={{ fontSize: '12px' }}>
              Click the + button on any task or drag a task here to add it
            </Text>
          </Empty>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
              gap: '12px',
              width: '100%'
            }}
          >
            {plateTodos.map((todo) => (
              <DraggablePlateCard
                key={todo.id}
                todo={todo}
                onRemove={handleRemove}
                onComplete={handleComplete}
              />
            ))}
          </div>
        )}
      </Card>

      {/* Trash Zone */}
      <div
        ref={setTrashRef}
        style={{
          width: '80px',
          minHeight: '120px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          border: isOverTrash ? '2px dashed #ff4d4f' : '2px dashed #d9d9d9',
          borderRadius: '8px',
          backgroundColor: isOverTrash ? '#fff1f0' : '#fafafa',
          padding: '16px',
          transition: 'all 0.3s'
        }}
      >
        <DeleteOutlined style={{ fontSize: '32px', color: isOverTrash ? '#ff4d4f' : '#8c8c8c' }} />
        <Text type="secondary" style={{ fontSize: '12px', marginTop: '8px', textAlign: 'center' }}>
          {isOverTrash ? 'Drop to remove' : 'Drag here'}
        </Text>
      </div>
    </div>
  );
};

export default PlateWidget;
