import { BellOutlined } from '@ant-design/icons';
import { useState, useEffect } from 'react';

interface NotificationNotchProps {
  visible: boolean;
  onClick: () => void;
  unreadCount?: number;
}

export default function NotificationNotch({ visible, onClick, unreadCount = 0 }: NotificationNotchProps) {
  // Load saved position from localStorage or use default (centered vertically)
  const [position, setPosition] = useState(() => {
    const saved = localStorage.getItem('notificationBellPosition');
    if (saved) {
      return JSON.parse(saved);
    }
    // Default to vertically centered
    const centerY = (window.innerHeight - 60) / 2;
    return { y: centerY };
  });

  const [isDragging, setIsDragging] = useState(false);
  const [hasDragged, setHasDragged] = useState(false);
  const [dragStart, setDragStart] = useState({ y: 0, startY: 0 });
  const [isHovered, setIsHovered] = useState(false);

  // Show if visible prop is true OR if hovering OR if dragging
  const shouldShow = visible || isHovered || isDragging;

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 0) { // Left mouse button
      setIsDragging(true);
      setHasDragged(false);
      setDragStart({
        y: e.clientY - position.y,
        startY: position.y
      });
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (isDragging) {
      const newY = e.clientY - dragStart.y;

      // Check if we've actually moved significantly
      const moveDistance = Math.abs(newY - dragStart.startY);
      if (moveDistance > 5) {
        setHasDragged(true);
      }

      // Keep within viewport bounds
      const boundedY = Math.max(0, Math.min(newY, window.innerHeight - 60));

      const newPosition = { y: boundedY };
      setPosition(newPosition);
      localStorage.setItem('notificationBellPosition', JSON.stringify(newPosition));
    }
  };

  const handleMouseUp = () => {
    if (isDragging) {
      setIsDragging(false);
      // Only trigger onClick if we didn't drag
      if (!hasDragged) {
        onClick();
      }
      // Reset hasDragged after a small delay to prevent immediate clicks
      setTimeout(() => setHasDragged(false), 100);
    }
  };

  const handleMouseEnter = () => {
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    if (!isDragging) {
      setIsHovered(false);
    }
  };

  // Add global mouse event listeners for dragging
  useEffect(() => {
    const mouseMoveHandler = (e: MouseEvent) => handleMouseMove(e);
    const mouseUpHandler = () => handleMouseUp();

    if (isDragging) {
      window.addEventListener('mousemove', mouseMoveHandler);
      window.addEventListener('mouseup', mouseUpHandler);

      return () => {
        window.removeEventListener('mousemove', mouseMoveHandler);
        window.removeEventListener('mouseup', mouseUpHandler);
      };
    }
  }, [isDragging, position, dragStart, hasDragged]);

  return (
    <div
      onMouseDown={handleMouseDown}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      style={{
        position: 'fixed',
        // When visible, peek out 30px (icon + padding). When hidden, slide completely off
        left: shouldShow ? '-50px' : '-80px',
        top: `${position.y}px`,
        width: '80px',
        height: '60px',
        background: 'linear-gradient(135deg, #1890ff 0%, #096dd9 100%)',
        cursor: isDragging ? 'grabbing' : 'grab',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
        paddingRight: '12px',
        boxShadow: shouldShow ? '2px 0 12px rgba(0,0,0,0.15)' : 'none',
        zIndex: 1000,
        transition: isDragging
          ? 'top 0s'
          : 'left 0.3s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.3s ease',
        userSelect: 'none',
        borderTopRightRadius: '30px',
        borderBottomRightRadius: '30px',
        borderTopLeftRadius: '0',
        borderBottomLeftRadius: '0'
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'white',
          fontSize: '24px',
          position: 'relative'
        }}
      >
        <BellOutlined />
        {unreadCount > 0 && (
          <div
            style={{
              position: 'absolute',
              top: '-8px',
              right: '-8px',
              background: '#ff4d4f',
              color: 'white',
              fontSize: '11px',
              fontWeight: 'bold',
              padding: '2px 6px',
              borderRadius: '10px',
              minWidth: '20px',
              textAlign: 'center',
              boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
            }}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </div>
        )}
      </div>
    </div>
  );
}
