import React, { useState } from 'react';
import {
  Layout,
  Typography,
  List,
  Tag,
  Button,
  Space,
  message,
  Tooltip,
  Modal,
  Empty,
  Card
} from 'antd';
import {
  CloseOutlined,
  DeleteOutlined,
  EyeOutlined,
  CalendarOutlined,
  HolderOutlined,
  ClearOutlined
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import AppNavigation from '../components/AppNavigation';
import relativeTime from 'dayjs/plugin/relativeTime';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  useGetPlateTodosQuery,
  useGetCategoriesQuery,
  useRemoveFromPlateMutation,
  useReorderPlateMutation,
  useClearPlateMutation,
  Todo
} from '../store/api';
import TaskDetailsModal from '../components/TaskDetailsModal';

dayjs.extend(relativeTime);

const { Header, Content } = Layout;
const { Title, Text } = Typography;

// Sortable todo item component
interface SortableTodoItemProps {
  todo: Todo;
  category?: { name: string; color: string; icon: string };
  onRemove: (id: number) => void;
  onView: (todo: Todo) => void;
}

const SortableTodoItem: React.FC<SortableTodoItemProps> = ({ todo, category, onRemove, onView }) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: todo.id! });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1
  };

  const getPriorityColor = (priority: number) => {
    if (priority >= 9) return 'red';
    if (priority >= 6) return 'orange';
    if (priority >= 3) return 'blue';
    return 'default';
  };

  return (
    <div ref={setNodeRef} style={style}>
      <List.Item
        style={{
          padding: '16px',
          marginBottom: '8px',
          background: '#fff',
          border: '1px solid #d9d9d9',
          borderRadius: '4px',
          cursor: 'move'
        }}
        actions={[
          <Tooltip title="View Details">
            <Button
              type="text"
              icon={<EyeOutlined />}
              onClick={() => onView(todo)}
            />
          </Tooltip>,
          <Tooltip title="Remove from Plate">
            <Button
              type="text"
              danger
              icon={<CloseOutlined />}
              onClick={() => onRemove(todo.id!)}
            />
          </Tooltip>
        ]}
      >
        <List.Item.Meta
          avatar={
            <div {...attributes} {...listeners} style={{ cursor: 'grab' }}>
              <HolderOutlined style={{ fontSize: '20px', color: '#999' }} />
            </div>
          }
          title={
            <Space>
              <Text strong>{todo.title}</Text>
              <Tag color={getPriorityColor(todo.priority || 0)}>
                P{todo.priority || 0}
              </Tag>
              {category && (
                <Tag color={category.color}>
                  {category.icon} {category.name}
                </Tag>
              )}
            </Space>
          }
          description={
            <Space direction="vertical" size={4}>
              {todo.description && <Text type="secondary">{todo.description}</Text>}
              {todo.due_date && (
                <Text type="secondary">
                  <CalendarOutlined /> Due {dayjs(todo.due_date).format('MMM D, YYYY')}
                  {' '} ({dayjs(todo.due_date).fromNow()})
                </Text>
              )}
            </Space>
          }
        />
      </List.Item>
    </div>
  );
};

const TodaysPlate: React.FC = () => {
  const navigate = useNavigate();
  const { data: plateTodos = [], isLoading: loading, refetch: fetchPlate } = useGetPlateTodosQuery();
  const { data: categories = [] } = useGetCategoriesQuery();
  const [removeFromPlate] = useRemoveFromPlateMutation();
  const [reorderPlate] = useReorderPlateMutation();
  const [clearPlate] = useClearPlateMutation();
  const [selectedTodo, setSelectedTodo] = useState<Todo | null>(null);
  const [isDetailsModalVisible, setIsDetailsModalVisible] = useState(false);
  const [clearModalVisible, setClearModalVisible] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates
    })
  );

  const getCategoryForTodo = (todo: Todo) => {
    if (!todo.category_id) return undefined;
    return categories.find(c => c.id === todo.category_id);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = plateTodos.findIndex(t => t.id === active.id);
      const newIndex = plateTodos.findIndex(t => t.id === over.id);

      if (oldIndex !== -1 && newIndex !== -1) {
        try {
          // Update server with new order (1-indexed)
          await reorderPlate({ todoId: active.id as number, newOrder: newIndex + 1 }).unwrap();

          message.success('Task reordered');
        } catch (error) {
          message.error('Failed to reorder task');
        }
      }
    }
  };

  const handleRemove = async (id: number) => {
    try {
      await removeFromPlate(id).unwrap();
      message.success('Task removed from plate');
    } catch (error) {
      message.error('Failed to remove task');
    }
  };

  const handleClear = async () => {
    try {
      await clearPlate().unwrap();
      setClearModalVisible(false);
      message.success('Plate cleared successfully');
    } catch (error) {
      message.error('Failed to clear plate');
    }
  };

  const handleView = (todo: Todo) => {
    setSelectedTodo(todo);
    setIsDetailsModalVisible(true);
  };

  return (
    <Layout style={{ height: '100vh' }}>
      <Header className="app-header">
        <AppNavigation />
      </Header>

      <Content style={{ padding: '24px', overflow: 'auto' }}>
        {/* Page Header with Task Count and Clear Button */}
        {plateTodos.length > 0 && (
          <div style={{
            marginBottom: '24px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '16px 24px',
            background: '#fff',
            borderRadius: '8px',
            border: '1px solid #f0f0f0'
          }}>
            <div>
              <Title level={4} style={{ margin: 0, marginBottom: '4px' }}>Today's Plate</Title>
              <Text type="secondary">
                {plateTodos.length} task{plateTodos.length !== 1 ? 's' : ''} on your plate
              </Text>
            </div>
            <Button
              danger
              icon={<ClearOutlined />}
              onClick={() => setClearModalVisible(true)}
            >
              Clear Plate
            </Button>
          </div>
        )}

        {plateTodos.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="No tasks on your plate yet"
            style={{ marginTop: '64px' }}
          >
            <Button type="primary" onClick={() => navigate('/')}>
              Add Tasks from Main View
            </Button>
          </Empty>
        ) : (
          <Card>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={plateTodos.map(t => t.id!)}
                strategy={verticalListSortingStrategy}
              >
                <List
                  loading={loading}
                  dataSource={plateTodos}
                  renderItem={(todo) => (
                    <SortableTodoItem
                      key={todo.id}
                      todo={todo}
                      category={getCategoryForTodo(todo)}
                      onRemove={handleRemove}
                      onView={handleView}
                    />
                  )}
                />
              </SortableContext>
            </DndContext>
          </Card>
        )}
      </Content>

      {/* Task Details Modal */}
      {selectedTodo && (
        <TaskDetailsModal
          todo={selectedTodo}
          visible={isDetailsModalVisible}
          onClose={() => {
            setIsDetailsModalVisible(false);
            setSelectedTodo(null);
          }}
          onUpdate={fetchPlate}
        />
      )}

      {/* Clear Confirmation Modal */}
      <Modal
        title="Clear Plate"
        open={clearModalVisible}
        onOk={handleClear}
        onCancel={() => setClearModalVisible(false)}
        okText="Clear"
        okButtonProps={{ danger: true }}
      >
        <p>Are you sure you want to clear all tasks from your plate?</p>
        <p>This will remove all {plateTodos.length} task{plateTodos.length !== 1 ? 's' : ''} from today's plate.</p>
      </Modal>
    </Layout>
  );
};

export default TodaysPlate;
