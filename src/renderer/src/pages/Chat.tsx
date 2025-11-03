import { useState, useEffect, useRef } from 'react';
import {
  Layout,
  Input,
  Button,
  Typography,
  Space,
  message,
  Spin,
  Card
} from 'antd';
import {
  SendOutlined,
  UserOutlined,
  RobotOutlined
} from '@ant-design/icons';
import { useGetTodoTreeQuery } from '../store/api';

const { Header, Content } = Layout;
const { Title, Paragraph } = Typography;
const { TextArea } = Input;

interface Message {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

export default function Chat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [hasApiKey, setHasApiKey] = useState(false);
  const { data: todos = [] } = useGetTodoTreeQuery();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    checkApiKey();
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const checkApiKey = async () => {
    try {
      const hasKey = await window.electronAPI.claude.hasApiKey();
      setHasApiKey(hasKey);

      if (hasKey) {
        setMessages([{
          role: 'assistant',
          content: 'Hello! I\'m your personal scheduling assistant. I can help you:\n\n• Prioritize tasks based on deadlines and time windows\n• Identify urgent tasks that need immediate attention\n• Suggest optimal order of operations for your day\n• Point out scheduling conflicts\n\nJust ask me things like "what should I prioritize today?" or "what\'s most urgent right now?"',
          timestamp: new Date()
        }]);
      }
    } catch (error) {
      console.error('Failed to check API key:', error);
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSend = async () => {
    if (!input.trim()) return;

    if (!hasApiKey) {
      message.error('Please configure your Claude API key in Settings first');
      return;
    }

    const userMessage: Message = {
      role: 'user',
      content: input,
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      // Prepare comprehensive todo context with all details
      const todoContext = {
        totalTodos: todos.length,
        todos: todos.map(t => ({
          id: t.id,
          title: t.title,
          description: t.description || null,
          details: t.details || null,  // Critical for scheduling info
          status: t.status,
          priority: t.priority,
          due_date: t.due_date || null,
          category_id: t.category_id || null,
          created_at: t.created_at,
          has_children: t.children && t.children.length > 0
        }))
      };

      const response = await window.electronAPI.claude.query(input, todoContext);

      const assistantMessage: Message = {
        role: 'assistant',
        content: response,
        timestamp: new Date()
      };

      setMessages(prev => [...prev, assistantMessage]);
    } catch (error: any) {
      message.error(error.message || 'Failed to get response from Claude');
      console.error('Claude API error:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  if (!hasApiKey) {
    return (
      <Layout style={{ height: '100vh' }}>
        <Content style={{ padding: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card style={{ maxWidth: 500, textAlign: 'center' }}>
            <RobotOutlined style={{ fontSize: 64, color: '#1890ff', marginBottom: 16 }} />
            <Title level={3}>Claude API Not Configured</Title>
            <Paragraph>
              To use the AI chat assistant, you need to configure your Claude API key.
            </Paragraph>
            <Button
              type="primary"
              size="large"
              onClick={() => window.electronAPI.window.openSettings()}
            >
              Go to Settings
            </Button>
          </Card>
        </Content>
      </Layout>
    );
  }

  return (
    <Layout className="chat-container">
      <Header style={{ background: '#001529', padding: '0 20px' }}>
        <Title level={4} style={{ color: 'white', margin: '16px 0' }}>
          <RobotOutlined /> Chat with Claude
        </Title>
      </Header>

      <Content className="chat-messages">
        <Space direction="vertical" style={{ width: '100%' }} size="large">
          {messages.map((msg, index) => (
            <div
              key={index}
              style={{
                display: 'flex',
                justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start'
              }}
            >
              <Card
                style={{
                  maxWidth: '80%',
                  background: msg.role === 'user' ? '#1890ff' : '#f0f0f0',
                  color: msg.role === 'user' ? 'white' : 'black',
                  borderRadius: 12
                }}
                bodyStyle={{ padding: '12px 16px' }}
              >
                <Space direction="vertical" size="small" style={{ width: '100%' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {msg.role === 'user' ? (
                      <UserOutlined />
                    ) : (
                      <RobotOutlined />
                    )}
                    <strong>{msg.role === 'user' ? 'You' : 'Claude'}</strong>
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</div>
                  <div
                    style={{
                      fontSize: 11,
                      opacity: 0.7,
                      textAlign: 'right'
                    }}
                  >
                    {msg.timestamp.toLocaleTimeString()}
                  </div>
                </Space>
              </Card>
            </div>
          ))}

          {loading && (
            <div style={{ textAlign: 'center' }}>
              <Spin />
            </div>
          )}

          <div ref={messagesEndRef} />
        </Space>
      </Content>

      <div className="chat-input-area">
        <Space.Compact style={{ width: '100%' }}>
          <TextArea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder="Ask me anything about your todos... (Press Enter to send, Shift+Enter for new line)"
            autoSize={{ minRows: 1, maxRows: 4 }}
            disabled={loading}
          />
          <Button
            type="primary"
            icon={<SendOutlined />}
            onClick={handleSend}
            loading={loading}
            style={{ height: 'auto' }}
          >
            Send
          </Button>
        </Space.Compact>
      </div>
    </Layout>
  );
}
