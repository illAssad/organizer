import React from 'react';
import { Badge, Button } from 'antd';
import { DownOutlined, RightOutlined } from '@ant-design/icons';
import '../styles/GroupHeader.css';

interface GroupHeaderProps {
  name: string;
  count: number;
  isExpanded: boolean;
  onToggle: () => void;
  color?: string;
}

const GroupHeader: React.FC<GroupHeaderProps> = ({
  name,
  count,
  isExpanded,
  onToggle,
  color
}) => {
  return (
    <div className="group-header" onClick={onToggle}>
      <Button
        type="text"
        icon={isExpanded ? <DownOutlined /> : <RightOutlined />}
        className="group-toggle"
      />
      <span className="group-name">{name}</span>
      <Badge
        count={count}
        style={{
          backgroundColor: color || '#1890ff'
        }}
        className="group-count"
      />
    </div>
  );
};

export default GroupHeader;
