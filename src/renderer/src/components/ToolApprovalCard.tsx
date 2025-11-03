import React from 'react';
import { Card, Button, Space, Descriptions, Tag } from 'antd';
import { CheckOutlined, CloseOutlined, RobotOutlined } from '@ant-design/icons';

interface ToolApprovalCardProps {
  toolName: string;
  toolInput: any;
  explanationText: string;
  onApprove: () => void;
  onReject: () => void;
  loading?: boolean;
}

const ToolApprovalCard: React.FC<ToolApprovalCardProps> = ({
  toolName,
  toolInput,
  explanationText,
  onApprove,
  onReject,
  loading = false
}) => {
  const getToolDisplayName = (name: string) => {
    switch (name) {
      case 'create_todo':
        return 'Create Todo';
      case 'create_multiple_todos':
        return 'Create Multiple Todos';
      case 'update_todo':
        return 'Update Todo';
      case 'delete_todo':
        return 'Delete Todo';
      default:
        return name;
    }
  };

  const getToolColor = (name: string) => {
    switch (name) {
      case 'create_todo':
      case 'create_multiple_todos':
        return 'green';
      case 'update_todo':
        return 'blue';
      case 'delete_todo':
        return 'red';
      default:
        return 'default';
    }
  };

  const renderToolDetails = () => {
    const items: any[] = [];

    switch (toolName) {
      case 'create_multiple_todos':
        items.push(
          { key: 'count', label: 'Number of Tasks', children: toolInput.todos?.length || 0 }
        );
        toolInput.todos?.forEach((todo: any, index: number) => {
          items.push(
            { key: `todo_${index}_title`, label: `Task ${index + 1}: Title`, children: todo.title },
            todo.description && { key: `todo_${index}_description`, label: `Task ${index + 1}: Description`, children: todo.description },
            todo.category_id !== undefined && { key: `todo_${index}_category`, label: `Task ${index + 1}: Category ID`, children: todo.category_id },
            todo.priority !== undefined && { key: `todo_${index}_priority`, label: `Task ${index + 1}: Priority`, children: todo.priority },
            todo.due_date && { key: `todo_${index}_due_date`, label: `Task ${index + 1}: Due Date`, children: new Date(todo.due_date).toLocaleString() }
          );
        });
        break;

      case 'create_todo':
        items.push(
          { key: 'title', label: 'Title', children: toolInput.title },
          toolInput.description && { key: 'description', label: 'Description', children: toolInput.description },
          toolInput.details && { key: 'details', label: 'Details', children: toolInput.details },
          toolInput.parent_id !== undefined && { key: 'parent_id', label: 'Parent Task ID', children: toolInput.parent_id },
          toolInput.category_id !== undefined && { key: 'category_id', label: 'Category ID', children: toolInput.category_id },
          toolInput.status && { key: 'status', label: 'Status', children: toolInput.status },
          toolInput.priority !== undefined && { key: 'priority', label: 'Priority', children: toolInput.priority },
          toolInput.due_date && { key: 'due_date', label: 'Due Date', children: new Date(toolInput.due_date).toLocaleString() }
        );
        break;

      case 'update_todo':
        items.push(
          { key: 'id', label: 'Task ID', children: toolInput.id },
          toolInput.title && { key: 'title', label: 'New Title', children: toolInput.title },
          toolInput.description && { key: 'description', label: 'New Description', children: toolInput.description },
          toolInput.details && { key: 'details', label: 'New Details', children: toolInput.details },
          toolInput.parent_id !== undefined && { key: 'parent_id', label: 'New Parent Task ID', children: toolInput.parent_id },
          toolInput.category_id !== undefined && { key: 'category_id', label: 'New Category ID', children: toolInput.category_id },
          toolInput.priority !== undefined && { key: 'priority', label: 'New Priority', children: toolInput.priority },
          toolInput.status && { key: 'status', label: 'New Status', children: toolInput.status },
          toolInput.due_date && { key: 'due_date', label: 'New Due Date', children: new Date(toolInput.due_date).toLocaleString() }
        );
        break;

      case 'delete_todo':
        items.push(
          { key: 'id', label: 'Task ID to Delete', children: toolInput.id }
        );
        break;
    }

    return items.filter(Boolean);
  };

  return (
    <Card
      style={{
        maxWidth: '85%',
        background: '#fff7e6',
        border: '2px solid #ffa940',
        borderRadius: 12
      }}
      bodyStyle={{ padding: '16px' }}
    >
      <Space direction="vertical" style={{ width: '100%' }} size="middle">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <RobotOutlined style={{ fontSize: 20, color: '#fa8c16' }} />
          <strong style={{ fontSize: 16 }}>Claude wants to perform an action</strong>
        </div>

        {explanationText && (
          <div style={{ padding: '8px 12px', background: '#fff', borderRadius: 6 }}>
            {explanationText}
          </div>
        )}

        <div>
          <Tag color={getToolColor(toolName)} style={{ fontSize: 14, padding: '4px 12px' }}>
            {getToolDisplayName(toolName)}
          </Tag>
        </div>

        <Descriptions
          bordered
          size="small"
          column={1}
          items={renderToolDetails()}
        />

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
          <Button
            icon={<CloseOutlined />}
            onClick={onReject}
            disabled={loading}
          >
            Reject
          </Button>
          <Button
            type="primary"
            icon={<CheckOutlined />}
            onClick={onApprove}
            loading={loading}
          >
            Approve & Execute
          </Button>
        </div>
      </Space>
    </Card>
  );
};

export default ToolApprovalCard;
