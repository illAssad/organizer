import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Modal, Input, Empty, Tag } from 'antd';
import { useNavigate } from 'react-router-dom';
import { SearchOutlined } from '@ant-design/icons';
import { useGetTodoTreeQuery, useGetMetricsQuery } from '../store/api';
import {
  buildSearchIndex,
  createSearchEngine,
  search,
  groupResultsByType,
  getTypeLabel,
  getTypeColor,
  SearchResult,
} from '../utils/searchIndex';
import './CommandPalette.css';

interface CommandPaletteProps {
  visible: boolean;
  onClose: () => void;
  onNewTodo?: () => void;
  onRecordMetric?: () => void;
}

export default function CommandPalette({
  visible,
  onClose,
  onNewTodo,
  onRecordMetric,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [notes, setNotes] = useState<any>(null);
  const inputRef = useRef<any>(null);
  const navigate = useNavigate();

  const { data: todos = [] } = useGetTodoTreeQuery();
  const { data: metrics = [] } = useGetMetricsQuery();

  // Fetch notes for search
  useEffect(() => {
    const fetchNotes = async () => {
      try {
        const response = await fetch('http://localhost:3456/api/notes/tree');
        if (response.ok) {
          const data = await response.json();
          setNotes(data);
        }
      } catch (error) {
        // Silently fail if notes API is not available
        console.error('Failed to fetch notes for search:', error);
      }
    };

    if (visible) {
      fetchNotes();
    }
  }, [visible]);

  // Build search index
  const searchIndex = useMemo(() => {
    return buildSearchIndex({ todos, metrics, notes }, { onNewTodo, onRecordMetric });
  }, [todos, metrics, notes, onNewTodo, onRecordMetric]);

  // Create search engine
  const searchEngine = useMemo(() => {
    return createSearchEngine(searchIndex);
  }, [searchIndex]);

  // Get search results
  const results = useMemo(() => {
    if (!query.trim()) {
      // Show recent/popular items when no query
      return searchIndex.slice(0, 10);
    }
    return search(query, searchEngine);
  }, [query, searchEngine, searchIndex]);

  // Group results by type
  const groupedResults = useMemo(() => {
    return groupResultsByType(results);
  }, [results]);

  // Flatten grouped results for keyboard navigation
  const flatResults = useMemo(() => {
    return results;
  }, [results]);

  // Reset selection when results change
  useEffect(() => {
    setSelectedIndex(0);
  }, [results]);

  // Focus input when modal opens
  useEffect(() => {
    if (visible) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
    } else {
      setQuery('');
      setSelectedIndex(0);
    }
  }, [visible]);

  // Handle keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.min(prev + 1, flatResults.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (flatResults[selectedIndex]) {
        handleSelect(flatResults[selectedIndex]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  // Handle result selection
  const handleSelect = (result: SearchResult) => {
    if (result.action) {
      result.action();
    } else if (result.path) {
      // For calendar results, pass the date in navigation state
      if (result.type === 'calendar' && result.metadata?.date) {
        navigate(result.path, { state: { selectedDate: result.metadata.date } });
      } else if (result.type === 'todo' && result.metadata?.todoId) {
        // For todo results, pass the todoId to scroll to and open modal
        navigate(result.path, { state: { todoId: result.metadata.todoId } });
      } else if (result.type === 'note' && result.metadata?.noteId) {
        // For note results, pass the noteId to open the note
        navigate(result.path, { state: { noteId: result.metadata.noteId } });
      } else {
        navigate(result.path);
      }
    }
    onClose();
  };

  // Render a single result
  const renderResult = (result: SearchResult, index: number) => {
    const isSelected = index === selectedIndex;

    return (
      <div
        key={result.id}
        className={`command-palette-result ${isSelected ? 'selected' : ''}`}
        onClick={() => handleSelect(result)}
        onMouseEnter={() => setSelectedIndex(index)}
      >
        <div className="result-icon">{result.icon}</div>
        <div className="result-content">
          <div className="result-title">{result.title}</div>
          {result.subtitle && <div className="result-subtitle">{result.subtitle}</div>}
        </div>
        <Tag color={getTypeColor(result.type)} className="result-tag">
          {getTypeLabel(result.type)}
        </Tag>
      </div>
    );
  };

  return (
    <Modal
      open={visible}
      onCancel={onClose}
      footer={null}
      width={600}
      className="command-palette-modal"
      closable={false}
      centered
    >
      <div className="command-palette">
        <Input
          ref={inputRef}
          prefix={<SearchOutlined />}
          placeholder="Search for anything... (Navigate with ↑↓, select with Enter)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          size="large"
          className="command-palette-input"
        />

        <div className="command-palette-results">
          {flatResults.length === 0 ? (
            <Empty
              description={
                query.trim()
                  ? 'No results found'
                  : 'Start typing to search tasks, metrics, settings, and more...'
              }
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            />
          ) : (
            <>
              {Array.from(groupedResults.entries()).map(([type, typeResults]) => (
                <div key={type} className="results-group">
                  <div className="results-group-header">
                    <Tag color={getTypeColor(type)}>{getTypeLabel(type)}</Tag>
                    <span className="results-count">{typeResults.length}</span>
                  </div>
                  <div className="results-group-items">
                    {typeResults.map((result) => {
                      const index = flatResults.indexOf(result);
                      return renderResult(result, index);
                    })}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>

        <div className="command-palette-footer">
          <div className="keyboard-hints">
            <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
            <span><kbd>Enter</kbd> Select</span>
            <span><kbd>Esc</kbd> Close</span>
          </div>
        </div>
      </div>
    </Modal>
  );
}
