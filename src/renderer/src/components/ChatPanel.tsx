import { useState, useEffect, useRef } from 'react';
import {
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
  RobotOutlined,
  CloseOutlined,
  DeleteOutlined,
  CheckCircleOutlined
} from '@ant-design/icons';
import { Todo, useGetTodoTreeQuery, useGetCategoriesQuery, useUpdateTodoMutation, useDeleteTodoMutation, useCompleteTodoMutation, useAddToPlateMutation } from '../store/api';
import ToolApprovalCard from './ToolApprovalCard';
import ChatTodoCard from './ChatTodoCard';
import TaskDetailsModal from './TaskDetailsModal';
import './ChatPanel.css';

const { Title } = Typography;
const { TextArea } = Input;

interface Message {
  role: 'user' | 'assistant' | 'tool_proposal';
  content: string;
  timestamp: Date;
  toolName?: string;
  toolInput?: any;
}

interface ChatPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ChatPanel({ isOpen, onClose }: ChatPanelProps) {
  const [messages, setMessages] = useState<Message[]>(() => {
    // Load messages from localStorage on initial render
    const saved = localStorage.getItem('chatMessages');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        // Convert timestamp strings back to Date objects
        return parsed.map((msg: any) => ({
          ...msg,
          timestamp: new Date(msg.timestamp)
        }));
      } catch (e) {
        console.error('Failed to parse saved messages:', e);
        return [];
      }
    }
    return [];
  });
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [approvingTool, setApprovingTool] = useState(false);
  const [selectedTodo, setSelectedTodo] = useState<Todo | null>(null);
  const [isDetailsModalVisible, setIsDetailsModalVisible] = useState(false);
  const { data: todos = [], isLoading: todosLoading, refetch: fetchTodoTree } = useGetTodoTreeQuery();
  const { data: categories = [] } = useGetCategoriesQuery();
  const [updateTodo] = useUpdateTodoMutation();
  const [deleteTodo] = useDeleteTodoMutation();
  const [completeTodo] = useCompleteTodoMutation();
  const [addToPlate] = useAddToPlateMutation();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Helper function to extract task IDs from Claude's message
  const extractTaskIds = (content: string): number[] => {
    const taskIds: number[] = [];
    // Match patterns like "task ID X", "task #X", "ID: X", etc.
    const patterns = [
      /task\s+(?:ID|id|#)\s*:?\s*(\d+)/gi,
      /\bid\s*:?\s*(\d+)/gi,
      /#(\d+)/g
    ];

    patterns.forEach(pattern => {
      const matches = content.matchAll(pattern);
      for (const match of matches) {
        const id = parseInt(match[1], 10);
        if (id && !taskIds.includes(id)) {
          taskIds.push(id);
        }
      }
    });

    return taskIds;
  };

  // Helper function to segment message by tasks
  // Returns: intro text (if any), then alternating task cards and insights
  const segmentMessageByTasks = (content: string): Array<{type: 'text' | 'task', content: string, taskId?: number}> => {
    const segments: Array<{type: 'text' | 'task', content: string, taskId?: number}> = [];

    // Find all task mentions with their positions
    const taskPattern = /(?:^|\n|\.)\s*(Task\s+(?:ID\s+)?#?(\d+)|#(\d+))(?:\s*[:\-\s])/gim;
    const matches = [...content.matchAll(taskPattern)];

    if (matches.length === 0) {
      // No task mentions, return content as single text segment
      segments.push({type: 'text', content});
      return segments;
    }

    let currentPos = 0;

    // Add intro text if it exists (before first task mention)
    if (matches[0].index! > 0) {
      const introText = content.substring(0, matches[0].index!).trim();
      if (introText) {
        segments.push({type: 'text', content: introText});
      }
    }

    // Process each task mention
    for (let i = 0; i < matches.length; i++) {
      const match = matches[i];
      const taskId = parseInt(match[2] || match[3], 10);
      const matchEnd = match.index! + match[0].length;

      // Find where this task's insight ends (next task mention or end of content)
      const nextMatchStart = i < matches.length - 1 ? matches[i + 1].index! : content.length;

      // Extract the insight text for this task
      const insightText = content.substring(matchEnd, nextMatchStart).trim();

      // Add task marker and insight as separate segments
      segments.push({type: 'task', content: insightText, taskId});

      currentPos = nextMatchStart;
    }

    return segments;
  };

  // Helper function to find a todo by ID
  const findTodoById = (id: number): Todo | undefined => {
    const findInTree = (todoList: Todo[]): Todo | undefined => {
      for (const todo of todoList) {
        if (todo.id === id) return todo;
        if (todo.children && todo.children.length > 0) {
          const found = findInTree(todo.children);
          if (found) return found;
        }
      }
      return undefined;
    };
    return findInTree(todos);
  };

  // Helper function to get category for a todo
  const getCategoryForTodo = (todo: Todo) => {
    return categories.find(c => c.id === todo.category_id);
  };

  const handleViewTodo = (todo: Todo) => {
    setSelectedTodo(todo);
    setIsDetailsModalVisible(true);
  };

  const handleUpdateTodo = async (id: number, updates: Partial<Todo>) => {
    try {
      await updateTodo({ id, updates }).unwrap();
      message.success('Task updated successfully');
      fetchTodoTree();
      setIsDetailsModalVisible(false);
    } catch (error) {
      console.error('Failed to update todo:', error);
      message.error('Failed to update task');
    }
  };

  const handleDeleteTodo = async (id: number) => {
    try {
      await deleteTodo(id).unwrap();
      message.success('Task deleted successfully');
      fetchTodoTree();
      setIsDetailsModalVisible(false);
    } catch (error) {
      console.error('Failed to delete todo:', error);
      message.error('Failed to delete task');
    }
  };

  const handleCompleteTodo = async (id: number) => {
    try {
      await completeTodo(id).unwrap();
      message.success('Task completed!');
      fetchTodoTree();
    } catch (error) {
      console.error('Failed to complete todo:', error);
      message.error('Failed to complete task');
    }
  };

  const handleAddToPlate = async (id: number) => {
    try {
      await addToPlate({ todoId: id }).unwrap();
      message.success('Task added to Today\'s Plate');
    } catch (error) {
      console.error('Failed to add to plate:', error);
      message.error('Failed to add task to plate');
    }
  };

  const handleAcceptPlan = async () => {
    // Extract all task IDs from the last assistant message using segmentation
    const lastAssistantMsg = messages.filter(m => m.role === 'assistant').pop();
    if (!lastAssistantMsg) return;

    const segments = segmentMessageByTasks(lastAssistantMsg.content);
    const taskIds = segments
      .filter(seg => seg.type === 'task' && seg.taskId)
      .map(seg => seg.taskId!)
      .filter((id, index, self) => self.indexOf(id) === index); // Remove duplicates

    if (taskIds.length === 0) {
      message.warning('No tasks found in the plan');
      return;
    }

    try {
      // Add all tasks to plate
      for (const id of taskIds) {
        await addToPlate({ todoId: id }).unwrap();
      }
      message.success(`Added ${taskIds.length} task(s) to Today's Plate`);
    } catch (error) {
      console.error('Failed to add tasks to plate:', error);
      message.error('Failed to add some tasks to plate');
    }
  };

  useEffect(() => {
    checkApiKey();
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Save messages to localStorage whenever they change
  useEffect(() => {
    if (messages.length > 0) {
      localStorage.setItem('chatMessages', JSON.stringify(messages));
    }
  }, [messages]);

  const checkApiKey = async () => {
    try {
      const hasKey = await window.electronAPI.claude.hasApiKey();
      setHasApiKey(hasKey);

      // Check if we've shown initial insights
      const hasShownInitialInsights = localStorage.getItem('hasShownInitialInsights');

      // Only add welcome message if there are no existing messages AND we haven't shown insights yet
      if (hasKey && messages.length === 0 && !hasShownInitialInsights) {
        setMessages([{
          role: 'assistant',
          content: 'Hello! I\'m your personal scheduling assistant. Analyzing your tasks...',
          timestamp: new Date()
        }]);

        // Automatically generate insights
        await generateProactiveInsights();
        localStorage.setItem('hasShownInitialInsights', 'true');
      }
    } catch (error) {
      console.error('Failed to check API key:', error);
    }
  };

  const generateProactiveInsights = async () => {
    try {
      // Prepare todo context
      const todoContext = {
        totalTodos: todos.length,
        categories: categories.map(c => ({
          id: c.id,
          name: c.name,
          color: c.color,
          icon: c.icon
        })),
        todos: todos.map(t => ({
          id: t.id,
          title: t.title,
          description: t.description || null,
          details: t.details || null,
          status: t.status,
          priority: t.priority,
          due_date: t.due_date || null,
          category_id: t.category_id || null,
          created_at: t.created_at,
          has_children: t.children && t.children.length > 0
        }))
      };

      const insightPrompt = 'Analyze my current tasks and provide proactive insights: What needs immediate attention? What deadlines are approaching? What should I prioritize today? Be specific and concise.';
      const response = await window.electronAPI.claude.query(insightPrompt, todoContext);

      if (response.type === 'text') {
        setMessages([{
          role: 'assistant',
          content: response.text,
          timestamp: new Date()
        }]);
      }
    } catch (error) {
      console.error('Failed to generate insights:', error);
      setMessages([{
        role: 'assistant',
        content: 'Hello! I\'m your personal scheduling assistant. I can help you:\n\n• Prioritize tasks based on deadlines and time windows\n• Identify urgent tasks that need immediate attention\n• Suggest optimal order of operations for your day\n• Point out scheduling conflicts\n\nJust ask me things like "what should I prioritize today?" or "what\'s most urgent right now?"',
        timestamp: new Date()
      }]);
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
        categories: categories.map(c => ({
          id: c.id,
          name: c.name,
          color: c.color,
          icon: c.icon
        })),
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

      // Check if Claude wants to use a tool
      if (response.type === 'tool_use') {
        // Show tool approval request
        const toolProposalMessage: Message = {
          role: 'tool_proposal',
          content: response.text || 'I would like to perform an action...',
          toolName: response.tool_name,
          toolInput: response.tool_input,
          timestamp: new Date()
        };
        setMessages(prev => [...prev, toolProposalMessage]);
      } else {
        // Regular text response
        const assistantMessage: Message = {
          role: 'assistant',
          content: response.text || response,
          timestamp: new Date()
        };
        setMessages(prev => [...prev, assistantMessage]);
      }
    } catch (error: any) {
      message.error(error.message || 'Failed to get response from Claude');
      console.error('Claude API error:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleToolApprove = async (toolName: string, toolInput: any) => {
    setApprovingTool(true);
    try {
      const result = await window.electronAPI.claude.executeTool(toolName, toolInput);

      if (result.success) {
        message.success('Action completed successfully!');

        // Refresh the todos list to show the changes
        await fetchTodoTree();

        // Dispatch custom event to notify other components to refresh
        window.dispatchEvent(new CustomEvent('todos-updated'));

        // If this was a create_todo operation, dispatch new-todo-created event
        // Add delay to ensure React has time to re-render with the new data
        if (toolName === 'create_todo' && result.data && result.data.id) {
          setTimeout(() => {
            console.log('Dispatching new-todo-created event with ID:', result.data.id);
            window.dispatchEvent(new CustomEvent('new-todo-created', {
              detail: { todoId: result.data.id }
            }));
          }, 300);
        }

        // Add confirmation message
        const confirmationMessage: Message = {
          role: 'assistant',
          content: `✅ Action completed: ${toolName} was executed successfully.`,
          timestamp: new Date()
        };
        setMessages(prev => [...prev, confirmationMessage]);
      } else {
        message.error('Failed to execute action: ' + result.error);

        // Add error message
        const errorMessage: Message = {
          role: 'assistant',
          content: `❌ Action failed: ${result.error}`,
          timestamp: new Date()
        };
        setMessages(prev => [...prev, errorMessage]);
      }
    } catch (error: any) {
      message.error('Failed to execute action');
      console.error('Tool execution error:', error);

      const errorMessage: Message = {
        role: 'assistant',
        content: `❌ Action failed: ${error.message}`,
        timestamp: new Date()
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setApprovingTool(false);
    }
  };

  const handleResetConversation = () => {
    setMessages([]);
    localStorage.removeItem('chatMessages');
    localStorage.removeItem('hasShownInitialInsights');
    message.info('Conversation reset');

    // Regenerate proactive insights
    setTimeout(async () => {
      setMessages([{
        role: 'assistant',
        content: 'Hello! I\'m your personal scheduling assistant. Analyzing your tasks...',
        timestamp: new Date()
      }]);
      await generateProactiveInsights();
      localStorage.setItem('hasShownInitialInsights', 'true');
    }, 100);
  };

  const handleToolReject = () => {
    const rejectionMessage: Message = {
      role: 'assistant',
      content: 'Understood. Action was not performed. How else can I help?',
      timestamp: new Date()
    };
    setMessages(prev => [...prev, rejectionMessage]);
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  if (!hasApiKey) {
    return (
      <div className={`chat-panel ${isOpen ? 'chat-panel-open' : ''}`}>
        {/* Close button on left edge */}
        {isOpen && (
          <Button
            type="primary"
            shape="circle"
            icon={<CloseOutlined />}
            onClick={onClose}
            className="chat-panel-close-btn"
            title="Close chat"
          />
        )}
        <div className="chat-panel-header">
          <Title level={4} style={{ margin: 0 }}>
            <RobotOutlined /> Chat with Claude
          </Title>
        </div>
        <div className="chat-panel-content" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Card style={{ maxWidth: 400, textAlign: 'center' }}>
            <RobotOutlined style={{ fontSize: 64, color: '#1890ff', marginBottom: 16 }} />
            <Title level={4}>Claude API Not Configured</Title>
            <p>
              To use the AI chat assistant, you need to configure your Claude API key in Settings.
            </p>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className={`chat-panel ${isOpen ? 'chat-panel-open' : ''}`}>
      {/* Close button on left edge */}
      {isOpen && (
        <Button
          type="primary"
          shape="circle"
          icon={<CloseOutlined />}
          onClick={onClose}
          className="chat-panel-close-btn"
          title="Close chat"
        />
      )}
      <div className="chat-panel-header">
        <Title level={4} style={{ margin: 0 }}>
          <RobotOutlined /> Chat with Claude
        </Title>
        <Button
          type="text"
          icon={<DeleteOutlined />}
          onClick={handleResetConversation}
          title="Reset conversation"
          style={{ color: 'white' }}
        />
      </div>

      <div className="chat-panel-content">
        <Space direction="vertical" style={{ width: '100%' }} size="large">
          {messages.map((msg, index) => {
            // For tool proposals, render as before
            if (msg.role === 'tool_proposal') {
              return (
                <div
                  key={index}
                  style={{
                    display: 'flex',
                    justifyContent: 'flex-start'
                  }}
                >
                  <ToolApprovalCard
                    toolName={msg.toolName!}
                    toolInput={msg.toolInput!}
                    explanationText={msg.content}
                    onApprove={() => handleToolApprove(msg.toolName!, msg.toolInput!)}
                    onReject={handleToolReject}
                    loading={approvingTool}
                  />
                </div>
              );
            }

            // For user messages, render as simple card
            if (msg.role === 'user') {
              return (
                <div
                  key={index}
                  style={{
                    display: 'flex',
                    justifyContent: 'flex-end'
                  }}
                >
                  <Card
                    style={{
                      maxWidth: '85%',
                      background: '#1890ff',
                      color: 'white',
                      borderRadius: 12
                    }}
                    bodyStyle={{ padding: '12px 16px' }}
                  >
                    <Space direction="vertical" size="small" style={{ width: '100%' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <UserOutlined />
                        <strong>You</strong>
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
              );
            }

            // For assistant messages, use segmented layout
            const segments = segmentMessageByTasks(msg.content);

            return (
              <div key={index} style={{ width: '100%' }}>
                {segments.map((segment, segIndex) => {
                  if (segment.type === 'text') {
                    // Render text segment
                    return (
                      <div
                        key={`${index}-${segIndex}`}
                        style={{
                          display: 'flex',
                          justifyContent: 'flex-start',
                          marginBottom: 12
                        }}
                      >
                        <Card
                          style={{
                            maxWidth: '85%',
                            background: '#f0f0f0',
                            color: 'black',
                            borderRadius: 12
                          }}
                          bodyStyle={{ padding: '12px 16px' }}
                        >
                          <Space direction="vertical" size="small" style={{ width: '100%' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <RobotOutlined />
                              <strong>Claude</strong>
                            </div>
                            <div style={{ whiteSpace: 'pre-wrap' }}>{segment.content}</div>
                            {segIndex === segments.length - 1 && (
                              <div
                                style={{
                                  fontSize: 11,
                                  opacity: 0.7,
                                  textAlign: 'right'
                                }}
                              >
                                {msg.timestamp.toLocaleTimeString()}
                              </div>
                            )}
                          </Space>
                        </Card>
                      </div>
                    );
                  } else {
                    // Render task card + insight
                    const todo = segment.taskId ? findTodoById(segment.taskId) : null;
                    if (!todo) return null;

                    return (
                      <div
                        key={`${index}-${segIndex}`}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          marginBottom: 12,
                          gap: 8
                        }}
                      >
                        {/* Task Card */}
                        <div style={{ width: '85%' }}>
                          <ChatTodoCard
                            todo={todo}
                            category={getCategoryForTodo(todo)}
                            onView={handleViewTodo}
                            onDelete={handleDeleteTodo}
                            onComplete={handleCompleteTodo}
                            onAddToPlate={handleAddToPlate}
                          />
                        </div>

                        {/* Insight Text */}
                        {segment.content && (
                          <Card
                            style={{
                              maxWidth: '85%',
                              background: '#f0f0f0',
                              color: 'black',
                              borderRadius: 12,
                              marginLeft: 16
                            }}
                            bodyStyle={{ padding: '12px 16px' }}
                          >
                            <div style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>
                              {segment.content}
                            </div>
                            {segIndex === segments.length - 1 && (
                              <div
                                style={{
                                  fontSize: 11,
                                  opacity: 0.7,
                                  textAlign: 'right',
                                  marginTop: 8
                                }}
                              >
                                {msg.timestamp.toLocaleTimeString()}
                              </div>
                            )}
                          </Card>
                        )}
                      </div>
                    );
                  }
                })}
              </div>
            );
          })}

          {/* Accept Plan Button - show after last assistant message if it contains tasks */}
          {messages.length > 0 && messages[messages.length - 1].role === 'assistant' && !loading && (() => {
            const lastMsg = messages[messages.length - 1];
            const segments = segmentMessageByTasks(lastMsg.content);
            const taskIds = segments
              .filter(seg => seg.type === 'task' && seg.taskId)
              .map(seg => seg.taskId!)
              .filter((id, index, self) => self.indexOf(id) === index);
            return taskIds.length > 0 ? (
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16, marginBottom: 8 }}>
                <Button
                  type="primary"
                  size="large"
                  icon={<CheckCircleOutlined />}
                  onClick={handleAcceptPlan}
                  style={{
                    background: '#52c41a',
                    borderColor: '#52c41a',
                    fontWeight: 600,
                    height: '48px',
                    fontSize: '16px',
                    paddingLeft: '32px',
                    paddingRight: '32px'
                  }}
                >
                  Accept Plan - Add {taskIds.length} Task{taskIds.length !== 1 ? 's' : ''} to Today's Plate
                </Button>
              </div>
            ) : null;
          })()}

          {loading && (
            <div style={{ textAlign: 'center' }}>
              <Spin />
            </div>
          )}

          <div ref={messagesEndRef} />
        </Space>
      </div>

      <div className="chat-panel-input">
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

      {/* Task Details Modal */}
      {selectedTodo && (
        <TaskDetailsModal
          visible={isDetailsModalVisible}
          todo={selectedTodo}
          categories={categories}
          onClose={() => {
            setIsDetailsModalVisible(false);
            setSelectedTodo(null);
          }}
          onSave={handleUpdateTodo}
          onDelete={handleDeleteTodo}
        />
      )}
    </div>
  );
}
