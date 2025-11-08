import { useState, useEffect } from 'react';
import {
  Layout,
  Typography,
  Card,
  Table,
  Tag,
  Space,
  Spin,
  Empty,
  Button,
  App
} from 'antd';
import {
  BellOutlined,
  ClockCircleOutlined,
  CheckCircleOutlined,
  ReloadOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import AppNavigation from '../components/AppNavigation';

dayjs.extend(relativeTime);

const { Header, Content } = Layout;
const { Title, Paragraph } = Typography;

interface ScheduledNotification {
  id: number;
  todo_id: number;
  notification_type: '24h' | '1h';
  scheduled_time: string;
  sent_at: string | null;
  created_at: string;
  todo_title?: string;
  todo_description?: string;
  todo_due_date?: string;
}

export default function Notifications() {
  const { message: messageApi } = App.useApp();
  const [upcomingNotifications, setUpcomingNotifications] = useState<ScheduledNotification[]>([]);
  const [notificationHistory, setNotificationHistory] = useState<ScheduledNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    loadNotifications();

    // Refresh every 30 seconds
    const interval = setInterval(loadNotifications, 30000);
    return () => clearInterval(interval);
  }, []);

  const loadNotifications = async () => {
    try {
      const [upcomingRes, historyRes] = await Promise.all([
        fetch('http://localhost:3456/api/notifications/upcoming'),
        fetch('http://localhost:3456/api/notifications/history')
      ]);

      if (!upcomingRes.ok || !historyRes.ok) {
        throw new Error('Failed to load notifications');
      }

      const upcoming = await upcomingRes.json();
      const history = await historyRes.json();

      setUpcomingNotifications(upcoming);
      setNotificationHistory(history);
    } catch (error) {
      console.error('Error loading notifications:', error);
      messageApi.error('Failed to load notifications');
    } finally {
      setLoading(false);
    }
  };

  const handleProcessAll = async () => {
    setProcessing(true);
    try {
      const response = await fetch('http://localhost:3456/api/notifications/process-all', {
        method: 'POST'
      });

      if (!response.ok) {
        throw new Error('Failed to process todos');
      }

      const result = await response.json();

      messageApi.success(
        `Processed ${result.processed} todo(s), scheduled notifications for ${result.scheduled} todo(s)`
      );

      // Refresh notification lists
      await loadNotifications();
    } catch (error) {
      console.error('Error processing todos:', error);
      messageApi.error('Failed to process todos');
    } finally {
      setProcessing(false);
    }
  };

  const upcomingColumns = [
    {
      title: 'Task',
      dataIndex: 'todo_title',
      key: 'todo_title',
      render: (title: string, record: ScheduledNotification) => (
        <div>
          <div style={{ fontWeight: 500 }}>{title || 'Untitled Task'}</div>
          {record.todo_description && (
            <div style={{ fontSize: '12px', color: '#888' }}>
              {record.todo_description}
            </div>
          )}
        </div>
      )
    },
    {
      title: 'Type',
      dataIndex: 'notification_type',
      key: 'notification_type',
      width: 100,
      render: (type: string) => (
        <Tag color={type === '24h' ? 'blue' : 'orange'}>
          {type === '24h' ? '24 hours' : '1 hour'}
        </Tag>
      )
    },
    {
      title: 'Scheduled Time',
      dataIndex: 'scheduled_time',
      key: 'scheduled_time',
      width: 200,
      render: (time: string) => (
        <div>
          <div>{dayjs(time).format('MMM D, YYYY h:mm A')}</div>
          <div style={{ fontSize: '12px', color: '#888' }}>
            {dayjs(time).fromNow()}
          </div>
        </div>
      )
    },
    {
      title: 'Due Date',
      dataIndex: 'todo_due_date',
      key: 'todo_due_date',
      width: 180,
      render: (date: string) => (
        date ? dayjs(date).format('MMM D, YYYY h:mm A') : '-'
      )
    }
  ];

  const historyColumns = [
    {
      title: 'Task',
      dataIndex: 'todo_title',
      key: 'todo_title',
      render: (title: string, record: ScheduledNotification) => (
        <div>
          <div style={{ fontWeight: 500 }}>{title || 'Untitled Task'}</div>
          {record.todo_description && (
            <div style={{ fontSize: '12px', color: '#888' }}>
              {record.todo_description}
            </div>
          )}
        </div>
      )
    },
    {
      title: 'Type',
      dataIndex: 'notification_type',
      key: 'notification_type',
      width: 100,
      render: (type: string) => (
        <Tag color={type === '24h' ? 'blue' : 'orange'}>
          {type === '24h' ? '24 hours' : '1 hour'}
        </Tag>
      )
    },
    {
      title: 'Scheduled Time',
      dataIndex: 'scheduled_time',
      key: 'scheduled_time',
      width: 180,
      render: (time: string) => dayjs(time).format('MMM D, YYYY h:mm A')
    },
    {
      title: 'Sent At',
      dataIndex: 'sent_at',
      key: 'sent_at',
      width: 200,
      render: (time: string) => (
        <div>
          <div>{dayjs(time).format('MMM D, YYYY h:mm A')}</div>
          <div style={{ fontSize: '12px', color: '#888' }}>
            {dayjs(time).fromNow()}
          </div>
        </div>
      )
    }
  ];

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Header
        style={{
          background: '#fff',
          padding: '0 24px',
          borderBottom: '1px solid #f0f0f0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}
      >
        <Space>
          <Title level={3} style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '12px' }}>
            <BellOutlined />
            Notifications
          </Title>
          <Button
            type="primary"
            icon={<ReloadOutlined />}
            onClick={handleProcessAll}
            loading={processing}
          >
            Process All Todos
          </Button>
        </Space>
        <AppNavigation />
      </Header>

      <Content style={{ padding: '24px', background: '#f5f5f5' }}>
        <Space direction="vertical" size="large" style={{ width: '100%' }}>
          {/* Upcoming Notifications Section */}
          <Card
            title={
              <Space>
                <ClockCircleOutlined />
                <span>Upcoming Notifications</span>
                <Tag color="processing">{upcomingNotifications.length}</Tag>
              </Space>
            }
          >
            {loading ? (
              <div style={{ textAlign: 'center', padding: '40px' }}>
                <Spin size="large" />
              </div>
            ) : upcomingNotifications.length === 0 ? (
              <Empty
                description="No upcoming notifications"
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            ) : (
              <Table
                dataSource={upcomingNotifications}
                columns={upcomingColumns}
                rowKey="id"
                pagination={{
                  pageSize: 10,
                  showTotal: (total) => `Total ${total} notifications`
                }}
              />
            )}
          </Card>

          {/* Notification History Section */}
          <Card
            title={
              <Space>
                <CheckCircleOutlined />
                <span>Notification History</span>
                <Tag color="success">{notificationHistory.length}</Tag>
              </Space>
            }
          >
            {loading ? (
              <div style={{ textAlign: 'center', padding: '40px' }}>
                <Spin size="large" />
              </div>
            ) : notificationHistory.length === 0 ? (
              <Empty
                description="No notification history"
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            ) : (
              <Table
                dataSource={notificationHistory}
                columns={historyColumns}
                rowKey="id"
                pagination={{
                  pageSize: 10,
                  showTotal: (total) => `Total ${total} notifications`
                }}
              />
            )}
          </Card>
        </Space>
      </Content>
    </Layout>
  );
}
