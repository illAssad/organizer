import { useState, useEffect } from 'react';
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
  ClockCircleOutlined
} from '@ant-design/icons';
import { useNavigate, useLocation } from 'react-router-dom';

const { Title } = Typography;

interface AppNavigationProps {
  showTitle?: boolean;
  compact?: boolean;
}

export default function AppNavigation({ showTitle = true, compact = false }: AppNavigationProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  const [isCompactMode, setIsCompactMode] = useState(compact);

  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      setWindowWidth(width);
      // Auto compact if viewport is narrow (< 1400px) or if compact prop is true
      setIsCompactMode(compact || width < 1400);
    };

    handleResize(); // Initial check
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [compact]);

  const isActive = (path: string) => location.pathname === path;

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
      {showTitle && (
        <Title
          level={3}
          style={{ color: 'white', margin: 0, cursor: 'pointer', whiteSpace: 'nowrap' }}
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
          {!isCompactMode && 'Home'}
        </Button>
        <Button
          icon={<CoffeeOutlined />}
          onClick={() => navigate('/plate')}
          type={isActive('/plate') ? 'primary' : 'default'}
        >
          {!isCompactMode && "Today's Plate"}
        </Button>
        <Button
          icon={<CalendarOutlined />}
          onClick={() => navigate('/calendar')}
          type={isActive('/calendar') ? 'primary' : 'default'}
        >
          {!isCompactMode && 'Calendar'}
        </Button>
        <Button
          icon={<ClockCircleOutlined />}
          onClick={() => navigate('/timeline')}
          type={isActive('/timeline') ? 'primary' : 'default'}
        >
          {!isCompactMode && 'Timeline'}
        </Button>
        <Button
          icon={<LineChartOutlined />}
          onClick={() => navigate('/metrics')}
          type={isActive('/metrics') ? 'primary' : 'default'}
        >
          {!isCompactMode && 'Metrics'}
        </Button>
        <Button
          icon={<FileTextOutlined />}
          onClick={() => navigate('/notes')}
          type={isActive('/notes') ? 'primary' : 'default'}
        >
          {!isCompactMode && 'Notes'}
        </Button>
        <Button
          icon={<CheckCircleOutlined />}
          onClick={() => navigate('/completed')}
          type={isActive('/completed') ? 'primary' : 'default'}
        >
          {!isCompactMode && 'Completed'}
        </Button>
        <Button
          icon={<InboxOutlined />}
          onClick={() => navigate('/archived')}
          type={isActive('/archived') ? 'primary' : 'default'}
        >
          {!isCompactMode && 'Archive'}
        </Button>
        <Button
          icon={<SettingOutlined />}
          onClick={() => navigate('/settings')}
          type={isActive('/settings') ? 'primary' : 'default'}
        >
          {!isCompactMode && 'Settings'}
        </Button>
      </Space>
    </div>
  );
}
