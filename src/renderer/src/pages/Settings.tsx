import { useState, useEffect } from 'react';
import {
  Layout,
  Form,
  Input,
  Button,
  Switch,
  Typography,
  message,
  Divider,
  Space,
  Card,
  Select,
  InputNumber,
  Modal,
  App
} from 'antd';
import {
  SaveOutlined,
  DeleteOutlined,
  KeyOutlined,
  RocketOutlined,
  SettingOutlined,
  ExclamationCircleOutlined,
  DatabaseOutlined,
  BellOutlined,
  ArrowLeftOutlined
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useGetCategoriesQuery } from '../store/api';

const { Header, Content } = Layout;
const { Title, Paragraph } = Typography;
const { Option } = Select;

export default function Settings() {
  const navigate = useNavigate();
  const { modal, message: messageApi } = App.useApp();
  const [form] = Form.useForm();
  const [defaultsForm] = Form.useForm();
  const [notificationsForm] = Form.useForm();
  const { data: categories = [] } = useGetCategoriesQuery();
  const [hasApiKey, setHasApiKey] = useState(false);
  const [autoLaunch, setAutoLaunch] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      if (!window.electronAPI) {
        console.warn('Electron API not available - some features will be disabled');
        return;
      }

      const hasKey = await window.electronAPI.claude.hasApiKey();
      setHasApiKey(hasKey);

      const autoLaunchEnabled = await window.electronAPI.system.getAutoLaunch();
      setAutoLaunch(autoLaunchEnabled);
      form.setFieldValue('autoLaunch', autoLaunchEnabled);

      // Load notification settings
      const notificationSettings = await window.electronAPI.notifications.getSettings();
      setNotificationsEnabled(notificationSettings.enabled);
      notificationsForm.setFieldsValue({
        enabled: notificationSettings.enabled,
        sound: notificationSettings.sound,
        urgency: notificationSettings.urgency
      });

      // Load defaults from localStorage
      const defaults = {
        defaultCategory: localStorage.getItem('defaultCategory'),
        defaultStatus: localStorage.getItem('defaultStatus') || 'pending',
        defaultPriority: parseInt(localStorage.getItem('defaultPriority') || '0'),
        defaultSortBy: localStorage.getItem('defaultSortBy') || 'none',
        defaultGroupBy: localStorage.getItem('defaultGroupBy') || 'none'
      };
      defaultsForm.setFieldsValue(defaults);
    } catch (error) {
      messageApi.error('Failed to load settings');
    }
  };

  const handleSaveApiKey = async () => {
    if (!window.electronAPI) {
      messageApi.error('Electron API not available');
      return;
    }

    try {
      const apiKey = form.getFieldValue('apiKey');
      if (!apiKey) {
        messageApi.error('Please enter an API key');
        return;
      }

      setSaving(true);
      await window.electronAPI.claude.saveApiKey(apiKey);
      messageApi.success('API key saved and validated successfully');
      setHasApiKey(true);
      form.setFieldValue('apiKey', '');
    } catch (error: any) {
      messageApi.error(error.message || 'Failed to save API key. Please check if it\'s valid.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveApiKey = async () => {
    if (!window.electronAPI) {
      messageApi.error('Electron API not available');
      return;
    }

    try {
      await window.electronAPI.claude.removeApiKey();
      messageApi.success('API key removed');
      setHasApiKey(false);
    } catch (error) {
      messageApi.error('Failed to remove API key');
    }
  };

  const handleAutoLaunchChange = async (checked: boolean) => {
    if (!window.electronAPI) {
      messageApi.error('Electron API not available');
      return;
    }

    try {
      await window.electronAPI.system.setAutoLaunch(checked);
      setAutoLaunch(checked);
      messageApi.success(`Auto-launch ${checked ? 'enabled' : 'disabled'}`);
    } catch (error) {
      messageApi.error('Failed to update auto-launch setting');
    }
  };

  const handleSaveDefaults = async () => {
    try {
      const values = defaultsForm.getFieldsValue();

      // Save to localStorage
      if (values.defaultCategory) {
        localStorage.setItem('defaultCategory', values.defaultCategory);
      } else {
        localStorage.removeItem('defaultCategory');
      }
      localStorage.setItem('defaultStatus', values.defaultStatus || 'pending');
      localStorage.setItem('defaultPriority', String(values.defaultPriority || 0));
      localStorage.setItem('defaultSortBy', values.defaultSortBy || 'none');
      localStorage.setItem('defaultGroupBy', values.defaultGroupBy || 'none');

      messageApi.success('Default settings saved successfully');
    } catch (error) {
      messageApi.error('Failed to save default settings');
    }
  };

  const handleClearMetricData = () => {
    modal.confirm({
      title: 'Clear All Metric Data?',
      icon: <ExclamationCircleOutlined />,
      content: 'This will delete ALL metric data points and goals. Metric definitions will be kept. This action cannot be undone!',
      okText: 'Yes, Clear All Data',
      okType: 'danger',
      cancelText: 'Cancel',
      onOk: async () => {
        try {
          const response = await fetch('http://127.0.0.1:3456/api/admin/clear-metric-data', {
            method: 'POST',
          });
          if (response.ok) {
            messageApi.success('All metric data cleared successfully');
            window.location.reload();
          } else {
            throw new Error('Failed to clear data');
          }
        } catch (error) {
          messageApi.error('Failed to clear metric data');
        }
      },
    });
  };

  const handleClearTodoData = () => {
    modal.confirm({
      title: 'Clear All Todo Data?',
      icon: <ExclamationCircleOutlined />,
      content: 'This will delete ALL todos and tasks. Categories will be kept. This action cannot be undone!',
      okText: 'Yes, Clear All Data',
      okType: 'danger',
      cancelText: 'Cancel',
      onOk: async () => {
        try {
          const response = await fetch('http://127.0.0.1:3456/api/admin/clear-todo-data', {
            method: 'POST',
          });
          if (response.ok) {
            messageApi.success('All todo data cleared successfully');
            window.location.reload();
          } else {
            throw new Error('Failed to clear data');
          }
        } catch (error) {
          messageApi.error('Failed to clear todo data');
        }
      },
    });
  };

  const handleNotificationToggle = async (enabled: boolean) => {
    if (!window.electronAPI) {
      messageApi.error('Electron API not available');
      return;
    }

    setNotificationsEnabled(enabled);
    try {
      const currentValues = notificationsForm.getFieldsValue();
      await window.electronAPI.notifications.saveSettings({
        ...currentValues,
        enabled
      });
      messageApi.success(`Notifications ${enabled ? 'enabled' : 'disabled'}`);
    } catch (error) {
      messageApi.error('Failed to update notification settings');
    }
  };

  const handleSaveNotifications = async () => {
    if (!window.electronAPI) {
      messageApi.error('Electron API not available');
      return;
    }

    try {
      const values = notificationsForm.getFieldsValue();
      await window.electronAPI.notifications.saveSettings({
        enabled: notificationsEnabled,
        sound: values.sound !== undefined ? values.sound : true,
        urgency: values.urgency || 'normal'
      });
      messageApi.success('Notification settings saved successfully');
    } catch (error) {
      messageApi.error('Failed to save notification settings');
    }
  };

  const handleTestNotification = async () => {
    if (!window.electronAPI) {
      messageApi.error('Electron API not available');
      return;
    }

    try {
      const values = notificationsForm.getFieldsValue();
      await window.electronAPI.notifications.show({
        title: 'Test Notification',
        body: 'This is a test notification from Sticky Todo App!',
        silent: !values.sound,
        urgency: values.urgency || 'normal'
      });
      messageApi.success('Test notification sent!');
    } catch (error) {
      messageApi.error('Failed to send test notification');
    }
  };

  return (
    <Layout className="settings-container">
      <Header style={{ background: '#001529', padding: '0 20px', display: 'flex', alignItems: 'center', gap: '16px' }}>
        <Button
          icon={<ArrowLeftOutlined />}
          onClick={() => navigate('/')}
          type="text"
          style={{ color: 'white' }}
        >
          Back
        </Button>
        <Title level={3} style={{ color: 'white', margin: '16px 0' }}>
          Settings
        </Title>
      </Header>

      <Content className="settings-content">
        <Card>
          <Title level={4}>
            <KeyOutlined /> Claude API Configuration
          </Title>
          <Paragraph type="secondary">
            Configure your Claude API key to enable AI-powered task assistance.
            Your API key is encrypted and stored securely on your device.
          </Paragraph>

          {hasApiKey && (
            <div style={{ marginBottom: 16, padding: 12, background: '#f6ffed', border: '1px solid #b7eb8f', borderRadius: 6 }}>
              ✅ API key is configured
            </div>
          )}

          <Form form={form} layout="vertical">
            <Form.Item
              name="apiKey"
              label="Claude API Key"
              help="Get your API key from https://console.anthropic.com"
            >
              <Input.Password
                placeholder="sk-ant-api03-..."
                disabled={saving}
              />
            </Form.Item>

            <Space>
              <Button
                type="primary"
                icon={<SaveOutlined />}
                onClick={handleSaveApiKey}
                loading={saving}
              >
                Save API Key
              </Button>

              {hasApiKey && (
                <Button
                  danger
                  icon={<DeleteOutlined />}
                  onClick={handleRemoveApiKey}
                >
                  Remove API Key
                </Button>
              )}
            </Space>
          </Form>

          <Divider />

          <Title level={4}>
            <RocketOutlined /> Startup Settings
          </Title>
          <Paragraph type="secondary">
            Configure how the app behaves when you start your computer.
          </Paragraph>

          <Form layout="vertical">
            <Form.Item label="Launch on Startup">
              <Switch
                checked={autoLaunch}
                onChange={handleAutoLaunchChange}
                checkedChildren="ON"
                unCheckedChildren="OFF"
              />
            </Form.Item>
            <Paragraph type="secondary" style={{ marginTop: -16, marginBottom: 16 }}>
              Automatically start Sticky Todo App when you log in
            </Paragraph>
          </Form>

          <Divider />

          <Title level={4}>
            <BellOutlined /> Notifications
          </Title>
          <Paragraph type="secondary">
            Configure system notifications for todo reminders and updates.
          </Paragraph>

          <Form form={notificationsForm} layout="vertical">
            <Form.Item label="Enable Notifications">
              <Switch
                checked={notificationsEnabled}
                onChange={handleNotificationToggle}
                checkedChildren="ON"
                unCheckedChildren="OFF"
              />
            </Form.Item>
            <Paragraph type="secondary" style={{ marginTop: -16, marginBottom: 16 }}>
              Show desktop notifications for todo reminders
            </Paragraph>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <Form.Item
                name="sound"
                label="Play Sound"
                valuePropName="checked"
                initialValue={true}
              >
                <Switch
                  disabled={!notificationsEnabled}
                  checkedChildren="ON"
                  unCheckedChildren="OFF"
                />
              </Form.Item>

              <Form.Item
                name="urgency"
                label="Notification Priority"
                initialValue="normal"
              >
                <Select disabled={!notificationsEnabled}>
                  <Option value="low">Low</Option>
                  <Option value="normal">Normal</Option>
                  <Option value="critical">Critical</Option>
                </Select>
              </Form.Item>
            </div>

            <Space>
              <Button
                type="primary"
                icon={<SaveOutlined />}
                onClick={handleSaveNotifications}
                disabled={!notificationsEnabled}
              >
                Save Settings
              </Button>
              <Button
                icon={<BellOutlined />}
                onClick={handleTestNotification}
                disabled={!notificationsEnabled}
              >
                Test Notification
              </Button>
            </Space>
          </Form>

          <Divider />

          <Title level={4}>
            <SettingOutlined /> Default Values
          </Title>
          <Paragraph type="secondary">
            Set default values for new tasks and view preferences.
          </Paragraph>

          <Form form={defaultsForm} layout="vertical">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <Form.Item
                name="defaultCategory"
                label="Default Category"
              >
                <Select placeholder="None" allowClear>
                  {categories.map(cat => (
                    <Option key={cat.id} value={cat.id}>
                      {cat.icon} {cat.name}
                    </Option>
                  ))}
                </Select>
              </Form.Item>

              <Form.Item
                name="defaultStatus"
                label="Default Status"
              >
                <Select>
                  <Option value="pending">Pending</Option>
                  <Option value="in_progress">In Progress</Option>
                  <Option value="completed">Completed</Option>
                  <Option value="hidden">Hidden</Option>
                </Select>
              </Form.Item>

              <Form.Item
                name="defaultPriority"
                label="Default Priority (0-10)"
              >
                <InputNumber min={0} max={10} style={{ width: '100%' }} />
              </Form.Item>

              <Form.Item
                name="defaultSortBy"
                label="Default Sort By"
              >
                <Select>
                  <Option value="none">None</Option>
                  <Option value="due_date">Due Date</Option>
                  <Option value="priority">Priority</Option>
                  <Option value="created_date">Created Date</Option>
                  <Option value="title">Title (A-Z)</Option>
                </Select>
              </Form.Item>

              <Form.Item
                name="defaultGroupBy"
                label="Default Group By"
              >
                <Select>
                  <Option value="none">None</Option>
                  <Option value="category">Category</Option>
                  <Option value="status">Status</Option>
                  <Option value="priority_level">Priority Level</Option>
                  <Option value="due_date_range">Due Date Range</Option>
                </Select>
              </Form.Item>
            </div>

            <Button
              type="primary"
              icon={<SaveOutlined />}
              onClick={handleSaveDefaults}
            >
              Save Defaults
            </Button>
          </Form>

          <Divider />

          <Title level={4}>
            <DatabaseOutlined /> Data Management
          </Title>
          <Paragraph type="secondary">
            Dangerous operations for managing your application data.
          </Paragraph>

          <div style={{ background: '#fff2e8', border: '1px solid #ffbb96', borderRadius: 6, padding: 16, marginBottom: 16 }}>
            <Space direction="vertical" style={{ width: '100%' }}>
              <div>
                <strong>⚠️ Clear All Metric Data</strong>
                <Paragraph type="secondary" style={{ margin: '8px 0' }}>
                  Removes all metric data points and goals. Metric definitions (Weight, Exercise, etc.) will be kept.
                  Useful for removing sample data in development.
                </Paragraph>
                <Button
                  danger
                  icon={<DeleteOutlined />}
                  onClick={handleClearMetricData}
                >
                  Clear All Metric Data
                </Button>
              </div>

              <Divider style={{ margin: '12px 0' }} />

              <div>
                <strong>⚠️ Clear All Todo Data</strong>
                <Paragraph type="secondary" style={{ margin: '8px 0' }}>
                  Removes all todos and tasks. Categories will be kept.
                </Paragraph>
                <Button
                  danger
                  icon={<DeleteOutlined />}
                  onClick={handleClearTodoData}
                >
                  Clear All Todo Data
                </Button>
              </div>
            </Space>
          </div>

          <Divider />

          <Title level={4}>About</Title>
          <Paragraph>
            <strong>Sticky Todo App</strong> v1.0.0
            <br />
            A powerful todo list application with hierarchical tasks, AI integration, and smart notifications.
          </Paragraph>
        </Card>
      </Content>
    </Layout>
  );
}
