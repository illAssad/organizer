# Cross-Referencing System Design

## Overview
Enable bidirectional linking between Notes and TODOs using markdown syntax:
- `#123` - Reference to TODO with ID 123
- `@note-path` - Reference to Note by its path
- `/note/path/to-note.txt` - Alternative note reference syntax

## Completed

### ✅ Database Schema
- Added `cross_references` table with migration in `src/main/database/db.ts`
- Table structure:
  ```sql
  CREATE TABLE cross_references (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_type TEXT CHECK(source_type IN ('note', 'todo')) NOT NULL,
    source_id TEXT NOT NULL,
    target_type TEXT CHECK(target_type IN ('note', 'todo')) NOT NULL,
    target_id TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(source_type, source_id, target_type, target_id)
  );
  ```
- Indexes created for efficient lookups on source and target

## TODO: Implementation Steps

### 1. API Endpoints (`src/main/api/server.ts`)

Add these endpoints:

```typescript
// Get todos for autocomplete
server.get('/api/todos/search', async (request) => {
  const { query } = request.query as { query?: string };
  const db = getDatabase();
  let todos;

  if (query) {
    const stmt = db.prepare(`
      SELECT id, title, status
      FROM todos
      WHERE title LIKE ?
      ORDER BY title
      LIMIT 20
    `);
    todos = stmt.all(`%${query}%`);
  } else {
    const stmt = db.prepare(`
      SELECT id, title, status
      FROM todos
      ORDER BY title
      LIMIT 20
    `);
    todos = stmt.all();
  }

  return todos;
});

// Get notes for autocomplete
server.get('/api/notes/search', async (request) => {
  const { query } = request.query as { query?: string };
  const allNotes = notes.getAllNotes();

  if (query) {
    return allNotes
      .filter(note =>
        note.title.toLowerCase().includes(query.toLowerCase()) ||
        note.id.toLowerCase().includes(query.toLowerCase())
      )
      .slice(0, 20);
  }

  return allNotes.slice(0, 20);
});

// Create cross-reference
server.post('/api/cross-references', async (request) => {
  const { sourceType, sourceId, targetType, targetId } = request.body as {
    sourceType: 'note' | 'todo';
    sourceId: string;
    targetType: 'note' | 'todo';
    targetId: string;
  };

  const db = getDatabase();

  // Insert cross-reference (bidirectional)
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO cross_references
    (source_type, source_id, target_type, target_id)
    VALUES (?, ?, ?, ?)
  `);

  stmt.run(sourceType, sourceId, targetType, targetId);
  stmt.run(targetType, targetId, sourceType, sourceId);

  return { success: true };
});

// Get references for an item
server.get('/api/cross-references/:type/:id', async (request) => {
  const { type, id } = request.params as { type: string; id: string };
  const db = getDatabase();

  const stmt = db.prepare(`
    SELECT target_type, target_id, created_at
    FROM cross_references
    WHERE source_type = ? AND source_id = ?
  `);

  return stmt.all(type, id);
});

// Delete cross-reference
server.delete('/api/cross-references', async (request) => {
  const { sourceType, sourceId, targetType, targetId } = request.body as {
    sourceType: 'note' | 'todo';
    sourceId: string;
    targetType: 'note' | 'todo';
    targetId: string;
  };

  const db = getDatabase();

  const stmt = db.prepare(`
    DELETE FROM cross_references
    WHERE (source_type = ? AND source_id = ? AND target_type = ? AND target_id = ?)
       OR (source_type = ? AND source_id = ? AND target_type = ? AND target_id = ?)
  `);

  stmt.run(
    sourceType, sourceId, targetType, targetId,
    targetType, targetId, sourceType, sourceId
  );

  return { success: true };
});
```

### 2. Autocomplete Component (`src/renderer/src/components/ReferenceAutocomplete.tsx`)

Create a component that:
- Detects `#` or `@` typed in textarea
- Shows dropdown with search results
- Filters results as user types
- Inserts selected reference into markdown

```tsx
import { useState, useEffect, useRef } from 'react';
import { List, Input, Modal } from 'antd';
import { FileOutlined, CheckSquareOutlined } from '@ant-design/icons';

interface ReferenceAutocompleteProps {
  visible: boolean;
  position: { top: number; left: number };
  type: 'todo' | 'note';
  query: string;
  onSelect: (reference: string) => void;
  onClose: () => void;
}

export function ReferenceAutocomplete({
  visible,
  position,
  type,
  query,
  onSelect,
  onClose
}: ReferenceAutocompleteProps) {
  const [results, setResults] = useState<any[]>([]);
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
        const data = await response.json();
        setResults(data);
      } catch (error) {
        console.error('Failed to fetch results:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchResults();
  }, [visible, type, query]);

  if (!visible) return null;

  return (
    <div
      style={{
        position: 'fixed',
        top: position.top,
        left: position.left,
        zIndex: 1000,
        background: '#fff',
        boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
        borderRadius: '4px',
        maxWidth: '400px',
        maxHeight: '300px',
        overflow: 'auto'
      }}
    >
      <List
        size="small"
        loading={loading}
        dataSource={results}
        renderItem={(item) => (
          <List.Item
            style={{ cursor: 'pointer', padding: '8px 16px' }}
            onClick={() => {
              const ref = type === 'todo'
                ? `#${item.id}`
                : `@${item.id}`;
              onSelect(ref);
            }}
          >
            <List.Item.Meta
              avatar={type === 'todo' ? <CheckSquareOutlined /> : <FileOutlined />}
              title={type === 'todo' ? item.title : item.title}
              description={type === 'todo' ? `#${item.id}` : `@${item.id}`}
            />
          </List.Item>
        )}
      />
    </div>
  );
}
```

### 3. Enhanced Markdown Editor (`src/renderer/src/pages/NotesView.tsx`)

Integrate autocomplete into the TextArea:

```tsx
const [autocompleteState, setAutocompleteState] = useState<{
  visible: boolean;
  type: 'todo' | 'note' | null;
  query: string;
  position: { top: number; left: number };
}>({
  visible: false,
  type: null,
  query: '',
  position: { top: 0, left: 0 }
});

const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
  const value = e.target.value;
  setEditingContent(value);

  // Check for # or @ at cursor position
  const cursorPos = e.target.selectionStart;
  const textBeforeCursor = value.substring(0, cursorPos);

  // Match #query or @query
  const todoMatch = textBeforeCursor.match(/#(\w*)$/);
  const noteMatch = textBeforeCursor.match(/@([\w-/]*)$/);

  if (todoMatch) {
    const rect = e.target.getBoundingClientRect();
    setAutocompleteState({
      visible: true,
      type: 'todo',
      query: todoMatch[1],
      position: {
        top: rect.top + 20,
        left: rect.left + 20
      }
    });
  } else if (noteMatch) {
    const rect = e.target.getBoundingClientRect();
    setAutocompleteState({
      visible: true,
      type: 'note',
      query: noteMatch[1],
      position: {
        top: rect.top + 20,
        left: rect.left + 20
      }
    });
  } else {
    setAutocompleteState(prev => ({ ...prev, visible: false }));
  }
};

const handleAutocompleteSelect = (reference: string) => {
  // Insert reference at cursor position
  const textarea = textAreaRef.current?.resizableTextArea?.textArea;
  if (textarea) {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;

    // Find the start of the current reference pattern
    const textBefore = editingContent.substring(0, start);
    const matchStart = textBefore.lastIndexOf(autocompleteState.type === 'todo' ? '#' : '@');

    const newContent =
      editingContent.substring(0, matchStart) +
      reference +
      ' ' +
      editingContent.substring(end);

    setEditingContent(newContent);
    setAutocompleteState(prev => ({ ...prev, visible: false }));

    // Set cursor after inserted reference
    setTimeout(() => {
      const newPos = matchStart + reference.length + 1;
      textarea.selectionStart = textarea.selectionEnd = newPos;
      textarea.focus();
    }, 0);
  }
};
```

### 4. Custom Markdown Renderer

Create custom components for rendering references:

```tsx
import ReactMarkdown from 'react-markdown';
import { Components } from 'react-markdown';

// Custom component for text nodes to render references
const TextRenderer: Components['text'] = ({ node, ...props }) => {
  const text = String(props.children);

  // Match #123 for todos or @note-path for notes
  const todoRegex = /#(\d+)/g;
  const noteRegex = /@([\w-/]+)/g;

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;

  // Find all matches
  let match;
  const matches: Array<{ type: 'todo' | 'note'; id: string; index: number; length: number }> = [];

  while ((match = todoRegex.exec(text)) !== null) {
    matches.push({ type: 'todo', id: match[1], index: match.index, length: match[0].length });
  }

  while ((match = noteRegex.exec(text)) !== null) {
    matches.push({ type: 'note', id: match[1], index: match.index, length: match[0].length });
  }

  // Sort by index
  matches.sort((a, b) => a.index - b.index);

  // Build parts
  matches.forEach((m, i) => {
    // Add text before match
    if (m.index > lastIndex) {
      parts.push(text.substring(lastIndex, m.index));
    }

    // Add clickable reference
    parts.push(
      <a
        key={`ref-${i}`}
        href="#"
        onClick={(e) => {
          e.preventDefault();
          handleReferenceClick(m.type, m.id);
        }}
        style={{
          color: m.type === 'todo' ? '#1890ff' : '#52c41a',
          textDecoration: 'underline',
          cursor: 'pointer'
        }}
      >
        {m.type === 'todo' ? `#${m.id}` : `@${m.id}`}
      </a>
    );

    lastIndex = m.index + m.length;
  });

  // Add remaining text
  if (lastIndex < text.length) {
    parts.push(text.substring(lastIndex));
  }

  return <>{parts}</>;
};

// Use in ReactMarkdown
<ReactMarkdown
  components={{
    text: TextRenderer
  }}
  remarkPlugins={[remarkGfm]}
>
  {content}
</ReactMarkdown>
```

### 5. Modal Note Viewer

Add a modal for viewing/editing referenced notes:

```tsx
const [noteModal, setNoteModal] = useState<{
  visible: boolean;
  note: Note | null;
  editing: boolean;
  content: string;
}>({
  visible: false,
  note: null,
  editing: false,
  content: ''
});

const handleReferenceClick = async (type: 'todo' | 'note', id: string) => {
  if (type === 'note') {
    try {
      const response = await fetch(`http://localhost:3456/api/notes/${encodeURIComponent(id)}`);
      const note = await response.json();

      setNoteModal({
        visible: true,
        note,
        editing: false,
        content: note.content
      });
    } catch (error) {
      message.error('Failed to load note');
    }
  } else {
    // Navigate to TODO in main app
    // Implementation depends on routing setup
    message.info(`Navigate to TODO #${id}`);
  }
};

// In JSX
<Modal
  title={noteModal.note?.title}
  open={noteModal.visible}
  onCancel={() => setNoteModal({ ...noteModal, visible: false })}
  width={800}
  footer={noteModal.editing ? [
    <Button key="cancel" onClick={() => setNoteModal({ ...noteModal, editing: false, content: noteModal.note?.content || '' })}>
      Cancel
    </Button>,
    <Button key="save" type="primary" onClick={handleSaveNoteModal}>
      Save
    </Button>
  ] : [
    <Button key="edit" onClick={() => setNoteModal({ ...noteModal, editing: true })}>
      Edit
    </Button>,
    <Button key="close" onClick={() => setNoteModal({ ...noteModal, visible: false })}>
      Close
    </Button>
  ]}
>
  {noteModal.editing ? (
    <TextArea
      value={noteModal.content}
      onChange={(e) => setNoteModal({ ...noteModal, content: e.target.value })}
      style={{ minHeight: '400px' }}
    />
  ) : (
    <div className="markdown-content">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>
        {noteModal.note?.content || ''}
      </ReactMarkdown>
    </div>
  )}
</Modal>
```

## Usage Examples

### In a Note:
```markdown
# Project Planning

## Tasks for this week
- Review design mockups #145
- Complete API integration #152
- Update documentation @docs/api-guide

See also: @meetings/2024-01-15-standup
```

### In a TODO Description:
```
Complete the user authentication feature

Reference documentation: @docs/auth-implementation
Related tasks: #140, #141
```

## Benefits

1. **Discoverability**: Easy to find related notes and todos
2. **Context**: Keep track of why tasks exist and what documentation supports them
3. **Navigation**: Click to jump between related items
4. **Bidirectional**: See what references an item from both directions
5. **Autocomplete**: Fast insertion with search

## Future Enhancements

1. **Backlinks**: Show "Referenced by" section in notes/todos
2. **Graph View**: Visual representation of connections
3. **Bulk Operations**: Update/delete references when items are moved/deleted
4. **Rich Previews**: Hover to see preview of referenced item
5. **Templates**: Pre-populated references for common patterns
