import React from 'react';
import { Button } from 'antd';
import { MessageOutlined, CloseOutlined } from '@ant-design/icons';
import './ChatFAB.css';

interface ChatFABProps {
  isOpen: boolean;
  onClick: () => void;
}

const ChatFAB: React.FC<ChatFABProps> = ({ isOpen, onClick }) => {
  // Hide FAB when chat is open
  if (isOpen) return null;

  return (
    <Button
      type="primary"
      shape="circle"
      size="large"
      icon={<MessageOutlined />}
      onClick={onClick}
      className="chat-fab"
    />
  );
};

export default ChatFAB;
