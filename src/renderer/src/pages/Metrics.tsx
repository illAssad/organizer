import { useState } from 'react';
import {
  Layout,
  Card,
  Row,
  Col,
  Statistic,
  Button,
  Modal,
  Form,
  InputNumber,
  Input,
  message,
  Spin,
  Typography,
  Space,
  Tag,
  DatePicker,
  Table,
  Popconfirm,
} from 'antd';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Area,
  AreaChart,
} from 'recharts';
import { PlusOutlined, ArrowUpOutlined, ArrowDownOutlined, MinusOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import {
  useGetActiveMetricsQuery,
  useGetMetricDataPointsQuery,
  useGetLatestMetricValueQuery,
  useCreateMetricDataPointMutation,
  useUpdateMetricDataPointMutation,
  useDeleteMetricDataPointMutation,
  useDeleteMetricMutation,
  Metric,
  MetricDataPoint,
} from '../store/api';
import AppNavigation from '../components/AppNavigation';
import CreateMetricModal from '../components/CreateMetricModal';

const { Header, Content } = Layout;
const { Title, Text } = Typography;

export default function Metrics() {
  const navigate = useNavigate();
  const { data: metrics = [], isLoading } = useGetActiveMetricsQuery();
  const [selectedMetric, setSelectedMetric] = useState<Metric | null>(null);
  const [isAddDataModalVisible, setIsAddDataModalVisible] = useState(false);
  const [isDetailsModalVisible, setIsDetailsModalVisible] = useState(false);
  const [isCreateMetricModalVisible, setIsCreateMetricModalVisible] = useState(false);
  const [form] = Form.useForm();
  const [editForm] = Form.useForm();
  const [editingPoint, setEditingPoint] = useState<MetricDataPoint | null>(null);
  const [metricToDelete, setMetricToDelete] = useState<Metric | null>(null);
  const [isDeleteMetricModalVisible, setIsDeleteMetricModalVisible] = useState(false);
  const [createDataPoint] = useCreateMetricDataPointMutation();
  const [updateDataPoint] = useUpdateMetricDataPointMutation();
  const [deleteDataPoint] = useDeleteMetricDataPointMutation();
  const [deleteMetric] = useDeleteMetricMutation();

  const handleAddData = (metric: Metric) => {
    setSelectedMetric(metric);
    form.resetFields();
    form.setFieldsValue({
      recorded_at: dayjs(),
    });
    setIsAddDataModalVisible(true);
  };

  const handleSubmitData = async (values: any) => {
    if (!selectedMetric?.id) return;

    try {
      await createDataPoint({
        metric_id: selectedMetric.id,
        value: values.value,
        notes: values.notes,
        recorded_at: values.recorded_at?.toISOString(),
      }).unwrap();

      message.success(`${selectedMetric.name} recorded successfully`);
      setIsAddDataModalVisible(false);
      form.resetFields();
    } catch (error) {
      message.error('Failed to record data');
    }
  };

  const handleViewDetails = (metric: Metric) => {
    setSelectedMetric(metric);
    setIsDetailsModalVisible(true);
  };

  const handleEditDataPoint = (dataPoint: MetricDataPoint) => {
    setEditingPoint(dataPoint);
    editForm.setFieldsValue({
      value: dataPoint.value,
      recorded_at: dayjs(dataPoint.recorded_at),
      notes: dataPoint.notes,
    });
  };

  const handleUpdateDataPoint = async (values: any) => {
    if (!editingPoint?.id || !selectedMetric?.id) return;

    try {
      await updateDataPoint({
        id: editingPoint.id,
        updates: {
          metric_id: selectedMetric.id,
          value: values.value,
          notes: values.notes,
          recorded_at: values.recorded_at?.toISOString(),
        },
      }).unwrap();

      message.success('Data point updated successfully');
      setEditingPoint(null);
      editForm.resetFields();
    } catch (error) {
      message.error('Failed to update data point');
    }
  };

  const handleDeleteDataPoint = async (id: number) => {
    if (!selectedMetric?.id) return;

    try {
      await deleteDataPoint({ id, metricId: selectedMetric.id }).unwrap();
      message.success('Data point deleted successfully');
    } catch (error) {
      message.error('Failed to delete data point');
    }
  };

  const handleDeleteMetric = (metric: Metric) => {
    setMetricToDelete(metric);
    setIsDeleteMetricModalVisible(true);
  };

  const confirmDeleteMetric = async () => {
    if (!metricToDelete?.id) return;

    try {
      await deleteMetric(metricToDelete.id).unwrap();
      message.success(`Metric "${metricToDelete.name}" deleted successfully`);
      setIsDeleteMetricModalVisible(false);
      setMetricToDelete(null);
      // Close details modal if it's the metric being deleted
      if (selectedMetric?.id === metricToDelete.id) {
        setIsDetailsModalVisible(false);
        setSelectedMetric(null);
      }
    } catch (error) {
      message.error('Failed to delete metric');
    }
  };

  const formatValue = (value: number, metric: Metric) => {
    if (metric.metric_type === 'currency') {
      return `$${value.toLocaleString()}`;
    } else if (metric.metric_type === 'duration') {
      return `${value} min`;
    } else if (metric.metric_type === 'percentage') {
      return `${value}%`;
    }
    return `${value}${metric.unit ? ` ${metric.unit}` : ''}`;
  };

  if (isLoading) {
    return (
      <Layout style={{ height: '100vh' }}>
        <Content style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <Spin size="large" />
        </Content>
      </Layout>
    );
  }

  return (
    <Layout style={{ height: '100vh', background: '#f0f2f5' }}>
      <Header className="app-header">
        <AppNavigation />
      </Header>

      <Content style={{ padding: '24px', overflow: 'auto' }}>
        <div style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Title level={3} style={{ margin: 0 }}>Metrics Dashboard</Title>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => setIsCreateMetricModalVisible(true)}
          >
            Create Custom Metric
          </Button>
        </div>

        {metrics.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '50px', color: '#999' }}>
            <Title level={4}>No metrics yet</Title>
            <p>Click "Create Custom Metric" to get started!</p>
          </div>
        ) : (
          <Row gutter={[16, 16]}>
            {metrics.map((metric) => (
              <Col xs={24} sm={12} lg={8} key={metric.id}>
                <MetricCard
                  metric={metric}
                  onAddData={handleAddData}
                  onViewDetails={handleViewDetails}
                  onDelete={handleDeleteMetric}
                  formatValue={formatValue}
                />
              </Col>
            ))}
          </Row>
        )}
      </Content>

      <Modal
        title={`Record ${selectedMetric?.name}`}
        open={isAddDataModalVisible}
        onCancel={() => setIsAddDataModalVisible(false)}
        footer={null}
      >
        <Form form={form} onFinish={handleSubmitData} layout="vertical">
          <Form.Item
            label="Value"
            name="value"
            rules={[{ required: true, message: 'Please enter a value' }]}
          >
            <InputNumber
              style={{ width: '100%' }}
              placeholder={`Enter ${selectedMetric?.name?.toLowerCase()}`}
              addonAfter={selectedMetric?.unit}
            />
          </Form.Item>

          <Form.Item label="Date & Time" name="recorded_at">
            <DatePicker showTime style={{ width: '100%' }} />
          </Form.Item>

          <Form.Item label="Notes" name="notes">
            <Input.TextArea rows={3} placeholder="Optional notes..." />
          </Form.Item>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">
                Record
              </Button>
              <Button onClick={() => setIsAddDataModalVisible(false)}>Cancel</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`${selectedMetric?.icon} ${selectedMetric?.name} - Data Points`}
        open={isDetailsModalVisible}
        onCancel={() => {
          setIsDetailsModalVisible(false);
          setEditingPoint(null);
          editForm.resetFields();
        }}
        footer={null}
        width={800}
      >
        {selectedMetric && (
          <MetricDetailsTable
            metric={selectedMetric}
            formatValue={formatValue}
            onEdit={handleEditDataPoint}
            onDelete={handleDeleteDataPoint}
            editingPoint={editingPoint}
            editForm={editForm}
            onUpdate={handleUpdateDataPoint}
            onCancelEdit={() => {
              setEditingPoint(null);
              editForm.resetFields();
            }}
          />
        )}
      </Modal>

      <CreateMetricModal
        visible={isCreateMetricModalVisible}
        onClose={() => setIsCreateMetricModalVisible(false)}
      />

      <Modal
        title="Delete Metric"
        open={isDeleteMetricModalVisible}
        onOk={confirmDeleteMetric}
        onCancel={() => {
          setIsDeleteMetricModalVisible(false);
          setMetricToDelete(null);
        }}
        okText="Delete"
        okButtonProps={{ danger: true }}
        cancelText="Cancel"
      >
        <p>
          Are you sure you want to delete the metric <strong>"{metricToDelete?.name}"</strong>?
        </p>
        <p style={{ color: '#ff4d4f' }}>
          This will permanently delete all data points associated with this metric. This action cannot be undone.
        </p>
      </Modal>
    </Layout>
  );
}

interface MetricCardProps {
  metric: Metric;
  onAddData: (metric: Metric) => void;
  onViewDetails: (metric: Metric) => void;
  onDelete: (metric: Metric) => void;
  formatValue: (value: number, metric: Metric) => string;
}

function MetricCard({ metric, onAddData, onViewDetails, onDelete, formatValue }: MetricCardProps) {
  const { data: latestData } = useGetLatestMetricValueQuery(metric.id!, {
    skip: !metric.id,
  });
  const { data: dataPoints = [] } = useGetMetricDataPointsQuery(
    { metricId: metric.id!, limit: 30 },
    { skip: !metric.id }
  );

  // Calculate trend
  const calculateTrend = () => {
    if (dataPoints.length < 2) return null;
    const sorted = [...dataPoints].sort(
      (a, b) => new Date(a.recorded_at!).getTime() - new Date(b.recorded_at!).getTime()
    );
    const recent = sorted[sorted.length - 1].value;
    const previous = sorted[sorted.length - 2].value;
    const change = recent - previous;
    const percentChange = (change / previous) * 100;
    return { change, percentChange, direction: change > 0 ? 'up' : change < 0 ? 'down' : 'neutral' };
  };

  const trend = calculateTrend();

  // Prepare chart data
  const chartData = [...dataPoints]
    .sort((a, b) => new Date(a.recorded_at!).getTime() - new Date(b.recorded_at!).getTime())
    .map((point) => ({
      date: dayjs(point.recorded_at).format('MMM D'),
      value: point.value,
    }));

  const getTrendIcon = () => {
    if (!trend) return <MinusOutlined />;
    if (trend.direction === 'up') {
      return metric.target_direction === 'increase' ? (
        <ArrowUpOutlined style={{ color: '#52c41a' }} />
      ) : (
        <ArrowUpOutlined style={{ color: '#ff4d4f' }} />
      );
    } else if (trend.direction === 'down') {
      return metric.target_direction === 'decrease' ? (
        <ArrowDownOutlined style={{ color: '#52c41a' }} />
      ) : (
        <ArrowDownOutlined style={{ color: '#ff4d4f' }} />
      );
    }
    return <MinusOutlined />;
  };

  return (
    <Card
      hoverable
      style={{ height: '100%', cursor: 'pointer' }}
      onClick={() => onViewDetails(metric)}
      title={
        <Space>
          <span>{metric.icon}</span>
          <span>{metric.name}</span>
          <Tag color={metric.color}>{metric.category}</Tag>
        </Space>
      }
      extra={
        <Space>
          <Button
            type="primary"
            size="small"
            icon={<PlusOutlined />}
            onClick={(e) => {
              e.stopPropagation();
              onAddData(metric);
            }}
          >
            Record
          </Button>
          <Button
            danger
            size="small"
            icon={<DeleteOutlined />}
            onClick={(e) => {
              e.stopPropagation();
              onDelete(metric);
            }}
          />
        </Space>
      }
    >
      <Statistic
        title="Current Value"
        value={latestData?.value ?? 0}
        formatter={(value) => formatValue(Number(value), metric)}
        prefix={getTrendIcon()}
        suffix={
          trend && (
            <Text type="secondary" style={{ fontSize: 14 }}>
              {trend.percentChange > 0 && '+'}
              {trend.percentChange.toFixed(1)}%
            </Text>
          )
        }
      />

      {metric.target_value && (
        <div style={{ marginTop: 16 }}>
          <Text type="secondary">
            Target: {formatValue(metric.target_value, metric)}
          </Text>
        </div>
      )}

      {chartData.length > 0 && (
        <div style={{ marginTop: 24, height: 150 }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id={`color-${metric.id}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={metric.color} stopOpacity={0.8} />
                  <stop offset="95%" stopColor={metric.color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="value"
                stroke={metric.color}
                fillOpacity={1}
                fill={`url(#color-${metric.id})`}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      {dataPoints.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Last updated: {dayjs(latestData?.recorded_at).fromNow()}
          </Text>
        </div>
      )}
    </Card>
  );
}

interface MetricDetailsTableProps {
  metric: Metric;
  formatValue: (value: number, metric: Metric) => string;
  onEdit: (dataPoint: MetricDataPoint) => void;
  onDelete: (id: number) => void;
  editingPoint: MetricDataPoint | null;
  editForm: any;
  onUpdate: (values: any) => void;
  onCancelEdit: () => void;
}

function MetricDetailsTable({
  metric,
  formatValue,
  onEdit,
  onDelete,
  editingPoint,
  editForm,
  onUpdate,
  onCancelEdit,
}: MetricDetailsTableProps) {
  const { data: dataPoints = [], isLoading } = useGetMetricDataPointsQuery(
    { metricId: metric.id!, limit: 100 },
    { skip: !metric.id }
  );

  const columns = [
    {
      title: 'Date & Time',
      dataIndex: 'recorded_at',
      key: 'recorded_at',
      render: (text: string, record: MetricDataPoint) => {
        if (editingPoint?.id === record.id) {
          return (
            <Form.Item name="recorded_at" style={{ margin: 0 }}>
              <DatePicker showTime style={{ width: '100%' }} />
            </Form.Item>
          );
        }
        return dayjs(text).format('MMM D, YYYY h:mm A');
      },
    },
    {
      title: 'Value',
      dataIndex: 'value',
      key: 'value',
      render: (value: number, record: MetricDataPoint) => {
        if (editingPoint?.id === record.id) {
          return (
            <Form.Item
              name="value"
              style={{ margin: 0 }}
              rules={[{ required: true, message: 'Please enter a value' }]}
            >
              <InputNumber style={{ width: '100%' }} />
            </Form.Item>
          );
        }
        return formatValue(value, metric);
      },
    },
    {
      title: 'Notes',
      dataIndex: 'notes',
      key: 'notes',
      render: (text: string | null, record: MetricDataPoint) => {
        if (editingPoint?.id === record.id) {
          return (
            <Form.Item name="notes" style={{ margin: 0 }}>
              <Input.TextArea rows={2} />
            </Form.Item>
          );
        }
        return text || '-';
      },
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_: any, record: MetricDataPoint) => {
        if (editingPoint?.id === record.id) {
          return (
            <Space>
              <Button type="link" size="small" onClick={() => editForm.submit()}>
                Save
              </Button>
              <Button type="link" size="small" onClick={onCancelEdit}>
                Cancel
              </Button>
            </Space>
          );
        }
        return (
          <Space>
            <Button
              type="link"
              size="small"
              icon={<EditOutlined />}
              onClick={() => onEdit(record)}
            >
              Edit
            </Button>
            <Popconfirm
              title="Delete this data point?"
              description="This action cannot be undone."
              onConfirm={() => onDelete(record.id!)}
              okText="Yes"
              cancelText="No"
            >
              <Button type="link" size="small" danger icon={<DeleteOutlined />}>
                Delete
              </Button>
            </Popconfirm>
          </Space>
        );
      },
    },
  ];

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <Text type="secondary">
          Total data points: {dataPoints.length}
        </Text>
      </div>

      <Form form={editForm} onFinish={onUpdate}>
        <Table
          columns={columns}
          dataSource={dataPoints}
          rowKey="id"
          loading={isLoading}
          pagination={{ pageSize: 10 }}
          size="small"
        />
      </Form>
    </div>
  );
}
