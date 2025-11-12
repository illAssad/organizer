import React, { useState, useEffect } from 'react';
import { Table, Switch, Button, Tag, Modal, Input, App, Space, Typography } from 'antd';
import { EditOutlined, UndoOutlined, AppleOutlined, WindowsOutlined } from '@ant-design/icons';
import {
  useGetHotkeysQuery,
  useUpdateHotkeyMutation,
  useResetHotkeysMutation,
  HotkeySetting,
} from '../store/api';

const { Text } = Typography;

export default function HotkeySettings() {
  const { data: hotkeys = [], isLoading } = useGetHotkeysQuery();
  const [updateHotkey] = useUpdateHotkeyMutation();
  const [resetHotkeys] = useResetHotkeysMutation();
  const { message } = App.useApp();

  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [editingHotkey, setEditingHotkey] = useState<HotkeySetting | null>(null);
  const [newHotkeyValue, setNewHotkeyValue] = useState('');
  const [isRecording, setIsRecording] = useState(false);

  const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;

  // Handle keyboard shortcuts for edit modal
  useEffect(() => {
    if (!isEditModalVisible) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't interfere with recording mode
      if (isRecording) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        setIsEditModalVisible(false);
        setEditingHotkey(null);
        setNewHotkeyValue('');
        setIsRecording(false);
      } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        handleSaveEdit();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEditModalVisible, isRecording]);

  // Format hotkey for display
  const formatHotkey = (hotkey: string): string => {
    return hotkey
      .replace('mod+', isMac ? '⌘ + ' : 'Ctrl + ')
      .replace('shift+', isMac ? '⇧ + ' : 'Shift + ')
      .replace('alt+', isMac ? '⌥ + ' : 'Alt + ')
      .toUpperCase();
  };

  // Handle enable/disable toggle
  const handleToggle = async (record: HotkeySetting) => {
    try {
      await updateHotkey({
        id: record.id,
        enabled: !record.enabled,
      }).unwrap();
      message.success(`Hotkey ${record.enabled ? 'disabled' : 'enabled'}`);
    } catch (error) {
      message.error('Failed to update hotkey');
    }
  };

  // Open edit modal
  const handleEditClick = (record: HotkeySetting) => {
    setEditingHotkey(record);
    setNewHotkeyValue(record.hotkey);
    setIsEditModalVisible(true);
  };

  // Handle keyboard recording
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isRecording) return;

    e.preventDefault();

    const keys: string[] = [];

    // Check for modifiers
    if (e.metaKey || e.ctrlKey) {
      keys.push('mod');
    }
    if (e.shiftKey) {
      keys.push('shift');
    }
    if (e.altKey) {
      keys.push('alt');
    }

    // Get the key
    const key = e.key.toLowerCase();
    if (key && key !== 'meta' && key !== 'control' && key !== 'shift' && key !== 'alt') {
      keys.push(key);
    }

    if (keys.length > 0) {
      const hotkeyString = keys.join('+');
      setNewHotkeyValue(hotkeyString);
      setIsRecording(false);
    }
  };

  // Save hotkey edit
  const handleSaveEdit = async () => {
    if (!editingHotkey || !newHotkeyValue) return;

    try {
      await updateHotkey({
        id: editingHotkey.id,
        hotkey: newHotkeyValue,
      }).unwrap();
      message.success('Hotkey updated successfully');
      setIsEditModalVisible(false);
      setEditingHotkey(null);
      setNewHotkeyValue('');
    } catch (error) {
      message.error('Failed to update hotkey');
    }
  };

  // Reset all hotkeys to defaults
  const handleResetAll = () => {
    Modal.confirm({
      title: 'Reset All Hotkeys?',
      content: 'This will reset all keyboard shortcuts to their default values. This action cannot be undone.',
      okText: 'Reset',
      okType: 'danger',
      cancelText: 'Cancel',
      onOk: async () => {
        try {
          await resetHotkeys().unwrap();
          message.success('All hotkeys reset to defaults');
        } catch (error) {
          message.error('Failed to reset hotkeys');
        }
      },
    });
  };

  const columns = [
    {
      title: 'Action',
      dataIndex: 'description',
      key: 'description',
      width: '40%',
      render: (text: string) => <strong>{text}</strong>,
    },
    {
      title: 'Hotkey',
      dataIndex: 'hotkey',
      key: 'hotkey',
      width: '30%',
      render: (hotkey: string) => (
        <Tag color="blue" style={{ fontFamily: 'monospace', fontSize: '12px' }}>
          {formatHotkey(hotkey)}
        </Tag>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'enabled',
      key: 'enabled',
      width: '15%',
      render: (enabled: boolean, record: HotkeySetting) => (
        <Switch checked={enabled} onChange={() => handleToggle(record)} />
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: '15%',
      render: (_: any, record: HotkeySetting) => (
        <Button
          size="small"
          icon={<EditOutlined />}
          onClick={() => handleEditClick(record)}
        >
          Edit
        </Button>
      ),
    },
  ];

  return (
    <div>
      <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Space>
          {isMac ? (
            <Tag icon={<AppleOutlined />} color="default">macOS</Tag>
          ) : (
            <Tag icon={<WindowsOutlined />} color="default">Windows/Linux</Tag>
          )}
          <Text type="secondary">
            {isMac ? 'Cmd (⌘)' : 'Ctrl'} is used as the modifier key
          </Text>
        </Space>
        <Button
          icon={<UndoOutlined />}
          onClick={handleResetAll}
          danger
        >
          Reset All to Defaults
        </Button>
      </div>

      <Table
        columns={columns}
        dataSource={hotkeys}
        rowKey="id"
        loading={isLoading}
        pagination={false}
        size="middle"
      />

      {/* Edit Hotkey Modal */}
      <Modal
        title="Edit Keyboard Shortcut"
        open={isEditModalVisible}
        onOk={handleSaveEdit}
        onCancel={() => {
          setIsEditModalVisible(false);
          setEditingHotkey(null);
          setNewHotkeyValue('');
          setIsRecording(false);
        }}
        okText="Save"
        cancelText="Cancel"
      >
        {editingHotkey && (
          <div>
            <p>
              <strong>Action:</strong> {editingHotkey.description}
            </p>
            <div style={{ marginTop: 16 }}>
              <Text strong>New Hotkey:</Text>
              <div style={{ marginTop: 8 }}>
                <Input
                  value={newHotkeyValue ? formatHotkey(newHotkeyValue) : 'Click "Record" and press keys'}
                  readOnly
                  onKeyDown={handleKeyDown}
                  placeholder="Press a key combination"
                  size="large"
                  style={{ marginBottom: 8 }}
                />
                <Button
                  type={isRecording ? 'primary' : 'default'}
                  onClick={() => setIsRecording(!isRecording)}
                  block
                >
                  {isRecording ? 'Recording... Press your keys' : 'Record New Hotkey'}
                </Button>
              </div>
              <div style={{ marginTop: 12 }}>
                <Text type="secondary" style={{ fontSize: '12px' }}>
                  Tip: Hold modifier keys (Cmd/Ctrl, Shift, Alt) and press a letter or number
                </Text>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
