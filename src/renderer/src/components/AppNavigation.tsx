import { Button, Space, Typography } from 'antd';
import {
  HomeOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  InboxOutlined,
  LineChartOutlined,
  SettingOutlined,
  CoffeeOutlined,
  FileTextOutlined,
  BellOutlined
} from '@ant-design/icons';
import { useNavigate, useLocation } from 'react-router-dom';

const { Title } = Typography;

interface AppNavigationProps {
  showTitle?: boolean;
}

export default function AppNavigation({ showTitle = true }: AppNavigationProps) {
  const navigate = useNavigate();
  const location = useLocation();

  const isActive = (path: string) => location.pathname === path;

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
      {showTitle && (
        <Title
          level={3}
          style={{ color: 'white', margin: 0, cursor: 'pointer' }}
          onClick={() => navigate('/')}
        >
          Sticky Todo App
        </Title>
      )}
      <Space>
        <Button
          icon={<HomeOutlined />}
          onClick={() => navigate('/')}
          type={isActive('/') ? 'primary' : 'default'}
        >
          Home
        </Button>
        <Button
          icon={<CoffeeOutlined />}
          onClick={() => navigate('/plate')}
          type={isActive('/plate') ? 'primary' : 'default'}
        >
          Today's Plate
        </Button>
        <Button
          icon={<CalendarOutlined />}
          onClick={() => navigate('/timeline')}
          type={isActive('/timeline') ? 'primary' : 'default'}
        >
          Timeline
        </Button>
        <Button
          icon={<LineChartOutlined />}
          onClick={() => navigate('/metrics')}
          type={isActive('/metrics') ? 'primary' : 'default'}
        >
          Metrics
        </Button>
        <Button
          icon={<FileTextOutlined />}
          onClick={() => navigate('/notes')}
          type={isActive('/notes') ? 'primary' : 'default'}
        >
          Notes
        </Button>
        <Button
          icon={<BellOutlined />}
          onClick={() => navigate('/notifications')}
          type={isActive('/notifications') ? 'primary' : 'default'}
        >
          Notifications
        </Button>
        <Button
          icon={<CheckCircleOutlined />}
          onClick={() => navigate('/completed')}
          type={isActive('/completed') ? 'primary' : 'default'}
        >
          Completed
        </Button>
        <Button
          icon={<InboxOutlined />}
          onClick={() => navigate('/archived')}
          type={isActive('/archived') ? 'primary' : 'default'}
        >
          Archive
        </Button>
        <Button
          icon={<SettingOutlined />}
          onClick={() => navigate('/settings')}
          type={isActive('/settings') ? 'primary' : 'default'}
        >
          Settings
        </Button>
      </Space>
    </div>
  );
}
