import { useState, useEffect } from 'react';
import {
  Card,
  Typography,
  Button,
  Space,
  List,
  Tag
} from 'antd';
import {
  CloseOutlined,
  CheckOutlined,
  ClockCircleOutlined
} from '@ant-design/icons';
import { Todo, useGetTodoTreeQuery, useCompleteTodoMutation } from '../store/api';
import dayjs from 'dayjs';

const { Title, Paragraph } = Typography;

export default function Popup() {
  const { data: todos = [] } = useGetTodoTreeQuery();
  const [completeTodo] = useCompleteTodoMutation();
  const [urgentTodos, setUrgentTodos] = useState<Todo[]>([]);

  useEffect(() => {
    // Filter todos that are due soon or overdue
    const now = new Date();
    const urgent = todos.filter(todo => {
      if (!todo.due_date) return false;
      const dueDate = new Date(todo.due_date);
      const hoursUntilDue = (dueDate.getTime() - now.getTime()) / (1000 * 60 * 60);
      return hoursUntilDue <= 2 && hoursUntilDue >= -24; // Due within 2 hours or overdue by less than 24 hours
    });

    setUrgentTodos(urgent);
  }, [todos]);

  const handleClose = () => {
    window.electronAPI.window.closePopup();
  };

  const handleComplete = async (todo: Todo) => {
    try {
      await completeTodo(todo.id!).unwrap();
    } catch (error) {
      console.error('Failed to complete todo:', error);
    }
  };

  const isOverdue = (dueDate: string) => {
    return new Date(dueDate) < new Date();
  };

  return (
    <div className="popup-container">
      <div className="popup-header">
        <Title level={4} style={{ margin: 0 }}>
          <ClockCircleOutlined /> Urgent Tasks
        </Title>
        <Button
          type="text"
          icon={<CloseOutlined />}
          onClick={handleClose}
        />
      </div>

      <div className="popup-todos">
        {urgentTodos.length === 0 ? (
          <Card style={{ textAlign: 'center', background: '#f6ffed' }}>
            <Paragraph>✅ No urgent tasks right now!</Paragraph>
          </Card>
        ) : (
          <List
            dataSource={urgentTodos}
            renderItem={todo => (
              <Card
                size="small"
                style={{
                  marginBottom: 8,
                  background: isOverdue(todo.due_date!) ? '#fff1f0' : '#e6f7ff'
                }}
              >
                <Space direction="vertical" style={{ width: '100%' }} size="small">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
                    <strong>{todo.title}</strong>
                    <Button
                      type="primary"
                      size="small"
                      icon={<CheckOutlined />}
                      onClick={() => handleComplete(todo)}
                    />
                  </div>

                  {todo.description && (
                    <Paragraph
                      type="secondary"
                      style={{ margin: 0, fontSize: 12 }}
                      ellipsis={{ rows: 2 }}
                    >
                      {todo.description}
                    </Paragraph>
                  )}

                  <div>
                    <Tag color={isOverdue(todo.due_date!) ? 'red' : 'orange'}>
                      {isOverdue(todo.due_date!) ? '⚠️ OVERDUE' : '⏰ DUE SOON'}
                    </Tag>
                    <Tag>
                      {dayjs(todo.due_date).format('MMM D, h:mm A')}
                    </Tag>
                  </div>
                </Space>
              </Card>
            )}
          />
        )}
      </div>

      <div style={{ marginTop: 16, textAlign: 'center' }}>
        <Button type="link" onClick={handleClose}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}
