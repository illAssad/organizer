import { useState, useEffect } from 'react';
import { List } from 'antd';
import { FileOutlined, CheckSquareOutlined } from '@ant-design/icons';

interface ReferenceAutocompleteProps {
  visible: boolean;
  position: { top: number; left: number };
  type: 'todo' | 'note';
  query: string;
  onSelect: (reference: string) => void;
  onClose: () => void;
}

interface TodoResult {
  id: number;
  title: string;
  status: string;
}

interface NoteResult {
  id: string;
  title: string;
}

export function ReferenceAutocomplete({
  visible,
  position,
  type,
  query,
  onSelect,
  onClose
}: ReferenceAutocompleteProps) {
  const [results, setResults] = useState<(TodoResult | NoteResult)[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;

    const fetchResults = async () => {
      setLoading(true);
      try {
        const endpoint = type === 'todo'
          ? `/api/todos/search?query=${encodeURIComponent(query)}`
          : `/api/notes/search?query=${encodeURIComponent(query)}`;

        const response = await fetch(`http://localhost:3456${endpoint}`);

        if (!response.ok) {
          console.error(`API returned ${response.status}: ${response.statusText}`);
          setResults([]);
          return;
        }

        const data = await response.json();

        // Ensure data is an array
        if (Array.isArray(data)) {
          setResults(data);
        } else {
          console.error('API returned non-array data:', data);
          setResults([]);
        }
      } catch (error) {
        console.error('Failed to fetch results:', error);
        setResults([]);
      } finally {
        setLoading(false);
      }
    };

    fetchResults();
  }, [visible, type, query]);

  if (!visible) return null;

  // Calculate centered position
  const centeredStyle = {
    position: 'fixed' as const,
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    zIndex: 10000,
    background: '#fff',
    boxShadow: '0 4px 16px rgba(0,0,0,0.25)',
    borderRadius: '8px',
    width: '600px',
    maxHeight: '500px',
    overflow: 'auto',
    border: '1px solid #d9d9d9'
  };

  return (
    <>
      {/* Backdrop */}
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.2)',
          zIndex: 9999
        }}
        onClick={onClose}
      />

      {/* Autocomplete Dropdown */}
      <div style={centeredStyle}>
      <List
        size="small"
        loading={loading}
        dataSource={results}
        locale={{ emptyText: 'No results found' }}
        renderItem={(item) => {
          const isTodo = type === 'todo';
          const todoItem = item as TodoResult;
          const noteItem = item as NoteResult;

          return (
            <List.Item
              style={{
                cursor: 'pointer',
                padding: '8px 16px',
                transition: 'background-color 0.2s'
              }}
              onClick={() => {
                const ref = isTodo
                  ? `@t${todoItem.id}`
                  : `@n:${noteItem.id}`;
                onSelect(ref);
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = '#f5f5f5';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              <List.Item.Meta
                avatar={isTodo ? <CheckSquareOutlined /> : <FileOutlined />}
                title={item.title}
                description={isTodo ? `@t${todoItem.id}` : `@n:${noteItem.id}`}
              />
            </List.Item>
          );
        }}
      />
      </div>
    </>
  );
}
