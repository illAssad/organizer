import { useState, useEffect, useRef } from 'react';
import {
  Drawer,
  Typography,
  Card,
  Tag,
  Space,
  Spin,
  Empty,
  Button,
  List,
  App
} from 'antd';
import {
  ClockCircleOutlined,
  CheckCircleOutlined,
  ReloadOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

const { Title } = Typography;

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

interface NotificationDrawerProps {
  open: boolean;
  onClose: () => void;
}

export default function NotificationDrawer({ open, onClose }: NotificationDrawerProps) {
  const { message: messageApi } = App.useApp();
  const [upcomingNotifications, setUpcomingNotifications] = useState<ScheduledNotification[]>([]);
  const [notificationHistory, setNotificationHistory] = useState<ScheduledNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [upcomingPage, setUpcomingPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [splitPosition, setSplitPosition] = useState(50); // percentage
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const pageSize = 20;

  useEffect(() => {
    if (open) {
      loadNotifications();

      // Load saved split position
      const savedPosition = localStorage.getItem('notificationSplitPosition');
      if (savedPosition) {
        setSplitPosition(parseFloat(savedPosition));
      }

      // Refresh every 30 seconds
      const interval = setInterval(loadNotifications, 30000);
      return () => clearInterval(interval);
    }
  }, [open]);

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

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging || !containerRef.current) return;

      const container = containerRef.current;
      const rect = container.getBoundingClientRect();
      const offsetY = e.clientY - rect.top;
      const percentage = (offsetY / rect.height) * 100;

      // Limit between 20% and 80%
      const newPosition = Math.max(20, Math.min(80, percentage));
      setSplitPosition(newPosition);
      localStorage.setItem('notificationSplitPosition', newPosition.toString());
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  const renderNotificationItem = (item: ScheduledNotification, isHistory: boolean) => (
    <List.Item
      key={item.id}
      style={{
        padding: '12px 16px',
        borderBottom: '1px solid #f0f0f0'
      }}
    >
      <div style={{ width: '100%' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '8px' }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 500, fontSize: '14px', marginBottom: '4px' }}>
              {item.todo_title || 'Untitled Task'}
            </div>
            {item.todo_description && (
              <div style={{ fontSize: '12px', color: '#888', marginBottom: '8px' }}>
                {item.todo_description}
              </div>
            )}
          </div>
          <Tag color={item.notification_type === '24h' ? 'blue' : 'orange'}>
            {item.notification_type === '24h' ? '24h' : '1h'}
          </Tag>
        </div>
        <Space size="small" style={{ fontSize: '12px', color: '#888' }}>
          {isHistory ? (
            <>
              <span>Sent: {dayjs(item.sent_at).format('MMM D, h:mm A')}</span>
              <span>({dayjs(item.sent_at).fromNow()})</span>
            </>
          ) : (
            <>
              <span>Due: {dayjs(item.scheduled_time).format('MMM D, h:mm A')}</span>
              <span>({dayjs(item.scheduled_time).fromNow()})</span>
            </>
          )}
        </Space>
      </div>
    </List.Item>
  );

  const upcomingPaginated = upcomingNotifications.slice(0, upcomingPage * pageSize);
  const historyPaginated = notificationHistory.slice(0, historyPage * pageSize);

  return (
    <Drawer
      title={
        <Space>
          <span>Notifications</span>
          <Button
            type="primary"
            icon={<ReloadOutlined />}
            onClick={handleProcessAll}
            loading={processing}
            size="small"
          >
            Process All
          </Button>
        </Space>
      }
      placement="left"
      onClose={onClose}
      open={open}
      width={500}
      styles={{ body: { padding: 0 } }}
    >
      <div
        ref={containerRef}
        style={{
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          userSelect: isDragging ? 'none' : 'auto'
        }}
      >
        {/* Upcoming Notifications Section */}
        <div
          style={{
            height: `${splitPosition}%`,
            overflow: 'auto',
            display: 'flex',
            flexDirection: 'column'
          }}
        >
          <div
            style={{
              padding: '12px 16px',
              background: '#fafafa',
              borderBottom: '1px solid #f0f0f0',
              position: 'sticky',
              top: 0,
              zIndex: 1
            }}
          >
            <Space>
              <ClockCircleOutlined style={{ color: '#1890ff' }} />
              <span style={{ fontWeight: 500 }}>Upcoming</span>
              <Tag color="processing">{upcomingNotifications.length}</Tag>
            </Space>
          </div>
          <div style={{ flex: 1, overflow: 'auto' }}>
            {loading ? (
              <div style={{ textAlign: 'center', padding: '40px' }}>
                <Spin size="large" />
              </div>
            ) : upcomingNotifications.length === 0 ? (
              <Empty
                description="No upcoming notifications"
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                style={{ marginTop: '40px' }}
              />
            ) : (
              <List
                dataSource={upcomingPaginated}
                renderItem={(item) => renderNotificationItem(item, false)}
                loadMore={
                  upcomingPaginated.length < upcomingNotifications.length ? (
                    <div style={{ textAlign: 'center', padding: '12px' }}>
                      <Button onClick={() => setUpcomingPage(upcomingPage + 1)}>
                        Load More
                      </Button>
                    </div>
                  ) : null
                }
              />
            )}
          </div>
        </div>

        {/* Resizable Divider */}
        <div
          onMouseDown={handleMouseDown}
          style={{
            height: '8px',
            background: isDragging ? '#1890ff' : '#d9d9d9',
            cursor: 'ns-resize',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: isDragging ? 'none' : 'background 0.2s'
          }}
        >
          <div
            style={{
              width: '40px',
              height: '4px',
              background: 'white',
              borderRadius: '2px'
            }}
          />
        </div>

        {/* Notification History Section */}
        <div
          style={{
            height: `${100 - splitPosition}%`,
            overflow: 'auto',
            display: 'flex',
            flexDirection: 'column'
          }}
        >
          <div
            style={{
              padding: '12px 16px',
              background: '#fafafa',
              borderBottom: '1px solid #f0f0f0',
              position: 'sticky',
              top: 0,
              zIndex: 1
            }}
          >
            <Space>
              <CheckCircleOutlined style={{ color: '#52c41a' }} />
              <span style={{ fontWeight: 500 }}>History</span>
              <Tag color="success">{notificationHistory.length}</Tag>
            </Space>
          </div>
          <div style={{ flex: 1, overflow: 'auto' }}>
            {loading ? (
              <div style={{ textAlign: 'center', padding: '40px' }}>
                <Spin size="large" />
              </div>
            ) : notificationHistory.length === 0 ? (
              <Empty
                description="No notification history"
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                style={{ marginTop: '40px' }}
              />
            ) : (
              <List
                dataSource={historyPaginated}
                renderItem={(item) => renderNotificationItem(item, true)}
                loadMore={
                  historyPaginated.length < notificationHistory.length ? (
                    <div style={{ textAlign: 'center', padding: '12px' }}>
                      <Button onClick={() => setHistoryPage(historyPage + 1)}>
                        Load More
                      </Button>
                    </div>
                  ) : null
                }
              />
            )}
          </div>
        </div>
      </div>
    </Drawer>
  );
}
