import React, { useState, useEffect } from 'react';
import { Modal, Form, Input, Select, App } from 'antd';
import { useCreateMetricMutation } from '../store/api';

const { Option } = Select;
const { TextArea } = Input;

interface CreateMetricModalProps {
  visible: boolean;
  onClose: () => void;
}

export default function CreateMetricModal({ visible, onClose }: CreateMetricModalProps) {
  const [form] = Form.useForm();
  const [createMetric, { isLoading }] = useCreateMetricMutation();
  const { message } = App.useApp();

  // Handle keyboard shortcuts
  useEffect(() => {
    if (!visible) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCancel();
      } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        handleSubmit();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();

      await createMetric({
        name: values.name,
        description: values.description || '',
        category: values.category,
        unit: values.unit,
        metric_type: values.metric_type,
        color: '#1890ff', // Default color
        icon: '📊', // Default icon
        is_active: 1,
        display_order: 0,
      }).unwrap();

      message.success('Custom metric created successfully!');
      form.resetFields();
      onClose();
    } catch (error: any) {
      console.error('Failed to create metric:', error);
      message.error(error?.data?.error || 'Failed to create metric');
    }
  };

  const handleCancel = () => {
    form.resetFields();
    onClose();
  };

  return (
    <Modal
      title="Create Custom Metric"
      open={visible}
      onOk={handleSubmit}
      onCancel={handleCancel}
      confirmLoading={isLoading}
      okText="Create Metric"
      cancelText="Cancel"
      width={500}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          category: 'custom',
          metric_type: 'number',
        }}
      >
        <Form.Item
          label="Metric Name"
          name="name"
          rules={[{ required: true, message: 'Please enter a metric name' }]}
        >
          <Input placeholder="e.g., Daily Steps, Water Intake, Study Hours" />
        </Form.Item>

        <Form.Item label="Description" name="description">
          <TextArea
            rows={2}
            placeholder="Optional description of what this metric tracks"
          />
        </Form.Item>

        <Form.Item
          label="Category"
          name="category"
          rules={[{ required: true, message: 'Please select a category' }]}
        >
          <Select placeholder="Select a category">
            <Option value="health">Health</Option>
            <Option value="financial">Financial</Option>
            <Option value="productivity">Productivity</Option>
            <Option value="habit">Habit</Option>
            <Option value="custom">Custom</Option>
          </Select>
        </Form.Item>

        <Form.Item
          label="Unit of Measurement"
          name="unit"
          rules={[{ required: true, message: 'Please enter a unit' }]}
        >
          <Input placeholder="e.g., steps, liters, hours, USD, kg" />
        </Form.Item>

        <Form.Item
          label="Metric Type"
          name="metric_type"
          rules={[{ required: true, message: 'Please select a metric type' }]}
        >
          <Select placeholder="Select type">
            <Option value="number">Number</Option>
            <Option value="currency">Currency</Option>
            <Option value="duration">Duration (minutes)</Option>
            <Option value="percentage">Percentage</Option>
            <Option value="boolean">Yes/No</Option>
          </Select>
        </Form.Item>
      </Form>
    </Modal>
  );
}
