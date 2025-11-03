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
  InputNumber
} from 'antd';
import {
  SaveOutlined,
  DeleteOutlined,
  KeyOutlined,
  RocketOutlined,
  SettingOutlined
} from '@ant-design/icons';
import { useGetCategoriesQuery } from '../store/api';

const { Header, Content } = Layout;
const { Title, Paragraph } = Typography;
const { Option } = Select;

export default function Settings() {
  const [form] = Form.useForm();
  const [defaultsForm] = Form.useForm();
  const { data: categories = [] } = useGetCategoriesQuery();
  const [hasApiKey, setHasApiKey] = useState(false);
  const [autoLaunch, setAutoLaunch] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const hasKey = await window.electronAPI.claude.hasApiKey();
      setHasApiKey(hasKey);

      const autoLaunchEnabled = await window.electronAPI.system.getAutoLaunch();
      setAutoLaunch(autoLaunchEnabled);
      form.setFieldValue('autoLaunch', autoLaunchEnabled);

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
      message.error('Failed to load settings');
    }
  };

  const handleSaveApiKey = async () => {
    try {
      const apiKey = form.getFieldValue('apiKey');
      if (!apiKey) {
        message.error('Please enter an API key');
        return;
      }

      setSaving(true);
      await window.electronAPI.claude.saveApiKey(apiKey);
      message.success('API key saved and validated successfully');
      setHasApiKey(true);
      form.setFieldValue('apiKey', '');
    } catch (error: any) {
      message.error(error.message || 'Failed to save API key. Please check if it\'s valid.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveApiKey = async () => {
    try {
      await window.electronAPI.claude.removeApiKey();
      message.success('API key removed');
      setHasApiKey(false);
    } catch (error) {
      message.error('Failed to remove API key');
    }
  };

  const handleAutoLaunchChange = async (checked: boolean) => {
    try {
      await window.electronAPI.system.setAutoLaunch(checked);
      setAutoLaunch(checked);
      message.success(`Auto-launch ${checked ? 'enabled' : 'disabled'}`);
    } catch (error) {
      message.error('Failed to update auto-launch setting');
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

      message.success('Default settings saved successfully');
    } catch (error) {
      message.error('Failed to save default settings');
    }
  };

  return (
    <Layout className="settings-container">
      <Header style={{ background: '#001529', padding: '0 20px' }}>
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
            <Form.Item
              name="autoLaunch"
              label="Launch on Startup"
            >
              <Switch
                checked={autoLaunch}
                onChange={handleAutoLaunchChange}
                checkedChildren="ON"
                unCheckedChildren="OFF"
              />
              <Paragraph type="secondary" style={{ marginTop: 8 }}>
                Automatically start Sticky Todo App when you log in
              </Paragraph>
            </Form.Item>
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
