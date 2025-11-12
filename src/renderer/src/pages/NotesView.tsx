import { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Layout,
  Tree,
  List,
  Input,
  Button,
  Modal,
  Form,
  App,
  Popconfirm,
  Typography,
  Space,
  Empty,
  Spin,
  Dropdown,
  Tooltip,
  Row,
  Col
} from 'antd';
import type { MenuProps } from 'antd';
import {
  FileOutlined,
  FolderOutlined,
  PlusOutlined,
  DeleteOutlined,
  EditOutlined,
  SaveOutlined,
  FolderAddOutlined,
  SearchOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  QuestionCircleOutlined,
  CheckCircleOutlined,
  LoadingOutlined
} from '@ant-design/icons';
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import AppNavigation from '../components/AppNavigation';
import { ReferenceAutocomplete } from '../components/ReferenceAutocomplete';
import TaskDetailsModal, { Category, Todo } from '../components/TaskDetailsModal';
import './NotesView.css';

const { Header, Content } = Layout;
const { Title, Text } = Typography;
const { TextArea } = Input;

// Custom markdown renderer for cross-references
interface CrossReferenceRendererProps {
  content: string;
  onTodoClick: (id: string) => void;
  onNoteClick: (id: string) => void;
}

function CrossReferenceRenderer({ content, onTodoClick, onNoteClick }: CrossReferenceRendererProps) {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;

  // Find all references:
  // - @t123 or #123 for todos
  // - @n:note-path for notes (with prefix)
  // - @filename.txt for notes (without prefix, must have file extension)
  const todoNumRegex = /@t(\d+)/g;
  const todoHashRegex = /#(\d+)/g;
  const noteWithPrefixRegex = /@n:([\w\-/.]+)/g;
  const noteWithoutPrefixRegex = /@([\w\-/.]+\.\w+)/g; // Must have a file extension

  const matches: Array<{ type: 'todo' | 'note'; id: string; index: number; length: number; displayText: string }> = [];

  let match;

  // Match @t123 format
  while ((match = todoNumRegex.exec(content)) !== null) {
    matches.push({
      type: 'todo',
      id: match[1],
      index: match.index,
      length: match[0].length,
      displayText: match[0]
    });
  }

  // Match #123 format
  while ((match = todoHashRegex.exec(content)) !== null) {
    matches.push({
      type: 'todo',
      id: match[1],
      index: match.index,
      length: match[0].length,
      displayText: match[0]
    });
  }

  // Match @n:note-path format (with prefix)
  while ((match = noteWithPrefixRegex.exec(content)) !== null) {
    matches.push({
      type: 'note',
      id: match[1],
      index: match.index,
      length: match[0].length,
      displayText: match[0]
    });
  }

  // Match @filename.txt format (without prefix, but must have extension)
  while ((match = noteWithoutPrefixRegex.exec(content)) !== null) {
    // Only match if this isn't already part of a @n: reference
    const prevChar = match.index > 0 ? content[match.index - 1] : '';
    if (prevChar !== ':') {
      matches.push({
        type: 'note',
        id: match[1],
        index: match.index,
        length: match[0].length,
        displayText: match[0]
      });
    }
  }

  // Sort by index and remove overlapping matches (prefer longer matches)
  matches.sort((a, b) => {
    if (a.index !== b.index) return a.index - b.index;
    return b.length - a.length;
  });

  // Remove overlapping matches
  const filteredMatches = [];
  for (const match of matches) {
    const overlaps = filteredMatches.some(existing =>
      (match.index >= existing.index && match.index < existing.index + existing.length) ||
      (existing.index >= match.index && existing.index < match.index + match.length)
    );
    if (!overlaps) {
      filteredMatches.push(match);
    }
  }

  // Build parts
  filteredMatches.forEach((m, i) => {
    // Add text before match
    if (m.index > lastIndex) {
      parts.push(content.substring(lastIndex, m.index));
    }

    // Add clickable reference
    parts.push(
      <a
        key={`ref-${i}`}
        href="#"
        onClick={(e) => {
          e.preventDefault();
          if (m.type === 'todo') {
            onTodoClick(m.id);
          } else {
            onNoteClick(m.id);
          }
        }}
        style={{
          color: m.type === 'todo' ? '#1890ff' : '#52c41a',
          textDecoration: 'underline',
          cursor: 'pointer',
          fontWeight: 500
        }}
      >
        {m.displayText}
      </a>
    );

    lastIndex = m.index + m.length;
  });

  // Add remaining text
  if (lastIndex < content.length) {
    parts.push(content.substring(lastIndex));
  }

  return <>{parts}</>;
}

interface Note {
  id: string;
  title: string;
  content: string;
  path: string;
  folder: string;
  created_at: string;
  updated_at: string;
}

interface Folder {
  id: string;
  name: string;
  path: string;
  parent: string | null;
  children: Folder[];
  notes: Note[];
}

function NotesViewContent() {
  const { message } = App.useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [folderTree, setFolderTree] = useState<Folder | null>(null);
  const [selectedFolder, setSelectedFolder] = useState<string>('/');
  const [selectedNote, setSelectedNote] = useState<Note | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isNewNoteModalVisible, setIsNewNoteModalVisible] = useState(false);
  const [isNewFolderModalVisible, setIsNewFolderModalVisible] = useState(false);
  const [isRenameNoteModalVisible, setIsRenameNoteModalVisible] = useState(false);
  const [isRenameFolderModalVisible, setIsRenameFolderModalVisible] = useState(false);
  const [renameNoteId, setRenameNoteId] = useState<string | null>(null);
  const [renameFolderId, setRenameFolderId] = useState<string | null>(null);
  const [folderContextMenu, setFolderContextMenu] = useState<{ visible: boolean; x: number; y: number; folderId: string; folderName: string }>({ visible: false, x: 0, y: 0, folderId: '', folderName: '' });
  const [isSearchModalVisible, setIsSearchModalVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSearchIndex, setSelectedSearchIndex] = useState(0);
  const [newNoteForm] = Form.useForm();
  const [newFolderForm] = Form.useForm();
  const [renameNoteForm] = Form.useForm();
  const [renameFolderForm] = Form.useForm();
  const textAreaRef = useRef<any>(null);
  const folderPanelRef = useRef<any>(null);
  const noteListPanelRef = useRef<any>(null);
  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [isFolderPanelCollapsed, setIsFolderPanelCollapsed] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'typing' | 'saving' | 'saved'>('idle');
  const [lastSavedTime, setLastSavedTime] = useState<Date | null>(null);
  const [isNoteListPanelCollapsed, setIsNoteListPanelCollapsed] = useState(false);
  const [panelSizes, setPanelSizes] = useState<number[]>(() => {
    const saved = localStorage.getItem('notes-panel-sizes');
    return saved ? JSON.parse(saved) : [20, 25, 55];
  });
  const [isDeleteFolderModalVisible, setIsDeleteFolderModalVisible] = useState(false);
  const [folderToDelete, setFolderToDelete] = useState<{ id: string; name: string } | null>(null);
  const [isUnsavedChangesModalVisible, setIsUnsavedChangesModalVisible] = useState(false);
  const [pendingNote, setPendingNote] = useState<Note | null>(null);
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

  // State for viewing referenced notes/todos
  const [referenceModal, setReferenceModal] = useState<{
    visible: boolean;
    type: 'todo' | 'note' | null;
    id: string | null;
    data: any;
  }>({
    visible: false,
    type: null,
    id: null,
    data: null
  });

  // State for TODO details modal
  const [selectedTodo, setSelectedTodo] = useState<Todo | null>(null);
  const [isTodoModalVisible, setIsTodoModalVisible] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    fetchFolderTree();
    fetchCategories();
  }, []);

  // Handle navigation from command palette with noteId
  useEffect(() => {
    const state = location.state as { noteId?: string };
    if (state?.noteId && folderTree) {
      // Flatten notes to find the one with matching ID
      const flattenNotes = (folder: Folder): Note[] => {
        const result: Note[] = [];
        const flatten = (f: Folder) => {
          result.push(...f.notes);
          f.children.forEach(child => flatten(child));
        };
        flatten(folder);
        return result;
      };

      const flatNotes = flattenNotes(folderTree);
      const note = flatNotes.find(n => n.id === state.noteId);

      if (note) {
        // Select the note
        setSelectedNote(note);
        setSelectedFolder(note.folder);
        setEditingContent(note.content);
        setIsEditing(false); // Start in view mode
      }

      // Clear the navigation state to prevent repeated triggers
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state, folderTree]);

  // Keyboard shortcut for search (Cmd/Ctrl+P)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'p') {
        e.preventDefault();
        setIsSearchModalVisible(true);
        setSearchQuery('');
        setSelectedSearchIndex(0);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Auto-save when editing content changes
  useEffect(() => {
    // Only auto-save if we're in editing mode and have a selected note
    if (!isEditing || !selectedNote) {
      return;
    }

    // Transition to "typing" only from "saved" or "idle" states
    // Don't change if already "typing" or "saving" to prevent jitter
    if (autoSaveStatus === 'saved' || autoSaveStatus === 'idle') {
      setAutoSaveStatus('typing');
    }

    // Clear existing timer
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    // Set new timer - save after 1 second of inactivity
    autoSaveTimerRef.current = setTimeout(() => {
      handleSaveNote(true); // silent save
    }, 1000);

    // Cleanup on unmount or when dependencies change
    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [editingContent, isEditing]); // Removed selectedNote to prevent re-triggering after save

  const fetchCategories = async () => {
    try {
      const response = await fetch('http://localhost:3456/api/categories');
      if (!response.ok) {
        console.error('Failed to fetch categories:', response.status);
        return;
      }
      const data = await response.json();
      setCategories(data);
    } catch (error) {
      console.error('Failed to fetch categories:', error);
    }
  };

  const fetchFolderTree = async () => {
    try {
      setLoading(true);
      const response = await fetch('http://localhost:3456/api/notes/tree');

      if (!response.ok) {
        throw new Error(`Failed to fetch notes: ${response.status}`);
      }

      const data = await response.json();
      setFolderTree(data);
    } catch (error: any) {
      console.error('Failed to load notes:', error);
      message.error(error.message || 'Failed to load notes. The notes API may not be available yet.');
      setFolderTree(null);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateNote = async (values: { title: string }) => {
    try {
      const response = await fetch('http://localhost:3456/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          folderPath: selectedFolder,
          title: values.title,
          content: `# ${values.title}\n\n`
        })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error);
      }

      const newNote = await response.json();
      message.success('Note created successfully');
      setIsNewNoteModalVisible(false);
      newNoteForm.resetFields();
      await fetchFolderTree();
      setSelectedNote(newNote);
      setEditingContent(newNote.content);
      setIsEditing(true);
    } catch (error: any) {
      message.error(error.message || 'Failed to create note');
    }
  };

  const handleCreateFolder = async (values: { name: string }) => {
    try {
      const response = await fetch('http://localhost:3456/api/notes/folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          parentPath: selectedFolder,
          name: values.name
        })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error);
      }

      message.success('Folder created successfully');
      setIsNewFolderModalVisible(false);
      newFolderForm.resetFields();
      await fetchFolderTree();
    } catch (error: any) {
      message.error(error.message || 'Failed to create folder');
    }
  };

  const handleSaveNote = async (silent = false) => {
    if (!selectedNote) return;

    try {
      if (!silent) {
        setSaving(true);
      } else {
        setAutoSaveStatus('saving');
      }

      const response = await fetch(`http://localhost:3456/api/notes/${encodeURIComponent(selectedNote.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: editingContent })
      });

      if (!response.ok) {
        throw new Error('Failed to save note');
      }

      const updatedNote = await response.json();

      if (!silent) {
        message.success('Note saved successfully');
        setIsEditing(false);
      } else {
        // Show "saved" status and keep it visible
        setAutoSaveStatus('saved');
        setLastSavedTime(new Date());
      }

      setSelectedNote(updatedNote);
      await fetchFolderTree();
    } catch (error) {
      if (!silent) {
        message.error('Failed to save note');
      } else {
        console.error('Auto-save failed:', error);
        setAutoSaveStatus('idle');
      }
    } finally {
      if (!silent) {
        setSaving(false);
      }
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    try {
      const response = await fetch(`http://localhost:3456/api/notes/${encodeURIComponent(noteId)}`, {
        method: 'DELETE'
      });

      if (!response.ok) {
        throw new Error('Failed to delete note');
      }

      message.success('Note deleted successfully');
      if (selectedNote?.id === noteId) {
        setSelectedNote(null);
        setEditingContent('');
        setIsEditing(false);
      }
      await fetchFolderTree();
    } catch (error) {
      message.error('Failed to delete note');
    }
  };

  const handleSelectNote = async (note: Note) => {
    if (isEditing && selectedNote && selectedNote.id !== note.id) {
      setPendingNote(note);
      setIsUnsavedChangesModalVisible(true);
    } else {
      setSelectedNote(note);
      setEditingContent(note.content);
      setIsEditing(false);
      setAutoSaveStatus('idle');
    }
  };

  const handleEditNote = () => {
    if (selectedNote) {
      setEditingContent(selectedNote.content);
      setIsEditing(true);
    }
  };

  const handleCancelEdit = () => {
    if (selectedNote) {
      setEditingContent(selectedNote.content);
    }
    setIsEditing(false);
    setAutoSaveStatus('idle');
  };

  const handleDeleteFolder = async (folderId: string) => {
    try {
      const response = await fetch(`http://localhost:3456/api/notes/folders/${encodeURIComponent(folderId)}`, {
        method: 'DELETE'
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' }));
        console.error('Delete folder error:', errorData);
        throw new Error(errorData.error || 'Failed to delete folder');
      }

      message.success('Folder deleted successfully');
      // If current folder or its parent was deleted, select root
      if (selectedFolder === folderId || selectedFolder.startsWith(folderId + '/')) {
        setSelectedFolder('/');
      }
      await fetchFolderTree();
    } catch (error: any) {
      console.error('Failed to delete folder:', error);
      message.error(error.message || 'Failed to delete folder');
    }
  };

  const handleRenameNote = async (values: { title: string }) => {
    if (!renameNoteId) return;

    try {
      const response = await fetch(`http://localhost:3456/api/notes/rename/${encodeURIComponent(renameNoteId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: values.title })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error);
      }

      message.success('Note renamed successfully');
      setIsRenameNoteModalVisible(false);
      setRenameNoteId(null);
      renameNoteForm.resetFields();
      await fetchFolderTree();
    } catch (error: any) {
      message.error(error.message || 'Failed to rename note');
    }
  };

  const handleRenameFolder = async (values: { name: string }) => {
    if (!renameFolderId) return;

    try {
      const response = await fetch(`http://localhost:3456/api/notes/folders/rename/${encodeURIComponent(renameFolderId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: values.name })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error);
      }

      message.success('Folder renamed successfully');
      setIsRenameFolderModalVisible(false);
      setRenameFolderId(null);
      renameFolderForm.resetFields();
      await fetchFolderTree();
    } catch (error: any) {
      message.error(error.message || 'Failed to rename folder');
    }
  };

  const showRenameNoteModal = (noteId: string, currentTitle: string) => {
    setRenameNoteId(noteId);
    renameNoteForm.setFieldsValue({ title: currentTitle });
    setIsRenameNoteModalVisible(true);
  };

  const showRenameFolderModal = (folderId: string, currentName: string) => {
    setRenameFolderId(folderId);
    renameFolderForm.setFieldsValue({ name: currentName });
    setIsRenameFolderModalVisible(true);
  };

  // Get all notes (flat list) for searching
  const getAllNotesFlat = (): Note[] => {
    if (!folderTree) return [];

    const notes: Note[] = [];
    const collectNotes = (folder: Folder) => {
      if (folder.notes) {
        notes.push(...folder.notes);
      }
      if (folder.children) {
        folder.children.forEach(collectNotes);
      }
    };

    collectNotes(folderTree);
    return notes;
  };

  // Fuzzy search filter
  const filterNotes = (query: string): Note[] => {
    if (!query.trim()) return getAllNotesFlat();

    const lowerQuery = query.toLowerCase();
    return getAllNotesFlat().filter(note => {
      const titleMatch = note.title.toLowerCase().includes(lowerQuery);
      const contentMatch = note.content.toLowerCase().includes(lowerQuery);
      return titleMatch || contentMatch;
    });
  };

  // Handle selecting a note from search results
  const handleSelectSearchResult = (note: Note) => {
    setSelectedFolder(note.folder);
    handleSelectNote(note);
    setIsSearchModalVisible(false);
    setSearchQuery('');
    setSelectedSearchIndex(0);
  };

  // Handle keyboard navigation in search modal
  const handleSearchKeyDown = (e: React.KeyboardEvent, filteredNotes: Note[]) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedSearchIndex(prev => Math.min(prev + 1, filteredNotes.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedSearchIndex(prev => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter' && filteredNotes.length > 0) {
      e.preventDefault();
      handleSelectSearchResult(filteredNotes[selectedSearchIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsSearchModalVisible(false);
      setSearchQuery('');
      setSelectedSearchIndex(0);
    }
  };

  // Handle paste event for images
  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    // Check if clipboard contains an image
    for (let i = 0; i < items.length; i++) {
      const item = items[i];

      if (item.type.indexOf('image') !== -1) {
        e.preventDefault();

        const blob = item.getAsFile();
        if (!blob) continue;

        // Convert blob to base64
        const reader = new FileReader();
        reader.onload = async (event) => {
          try {
            const base64Data = event.target?.result as string;
            const extension = item.type.split('/')[1] || 'png';

            // Upload image to backend
            const response = await fetch('http://localhost:3456/api/notes/images', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ base64Data, extension })
            });

            if (!response.ok) {
              throw new Error('Failed to upload image');
            }

            const { filename } = await response.json();

            // Insert markdown image syntax at cursor position with HTTP URL
            const textarea = textAreaRef.current?.resizableTextArea?.textArea;
            if (textarea) {
              const start = textarea.selectionStart;
              const end = textarea.selectionEnd;
              const markdownImage = `![image](http://localhost:3456/api/notes/images/${filename})`;

              const newContent =
                editingContent.substring(0, start) +
                markdownImage +
                editingContent.substring(end);

              setEditingContent(newContent);

              // Set cursor position after the inserted image
              setTimeout(() => {
                textarea.selectionStart = textarea.selectionEnd = start + markdownImage.length;
                textarea.focus();
              }, 0);
            }

            message.success('Image pasted successfully');
          } catch (error) {
            console.error('Failed to paste image:', error);
            message.error('Failed to paste image');
          }
        };

        reader.readAsDataURL(blob);
        break;
      }
    }
  };

  // Handle text change to detect # or @ for autocomplete
  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    setEditingContent(value);

    // Check for @t or @n: or @ at cursor position
    const cursorPos = e.target.selectionStart;
    const textBeforeCursor = value.substring(0, cursorPos);

    // Match @t123, @n:note-path, or @filename (plain @ followed by filename)
    const todoMatch = textBeforeCursor.match(/@t(\d*)$/);
    const noteWithPrefixMatch = textBeforeCursor.match(/@n:([\w-/.]*)$/);
    const noteWithoutPrefixMatch = textBeforeCursor.match(/@([\w-/.]*)$/);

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
    } else if (noteWithPrefixMatch) {
      const rect = e.target.getBoundingClientRect();
      setAutocompleteState({
        visible: true,
        type: 'note',
        query: noteWithPrefixMatch[1],
        position: {
          top: rect.top + 20,
          left: rect.left + 20
        }
      });
    } else if (noteWithoutPrefixMatch && !textBeforeCursor.endsWith('@t')) {
      // Plain @ followed by characters (but not @t which is for todos)
      const rect = e.target.getBoundingClientRect();
      setAutocompleteState({
        visible: true,
        type: 'note',
        query: noteWithoutPrefixMatch[1],
        position: {
          top: rect.top + 20,
          left: rect.left + 20
        }
      });
    } else {
      setAutocompleteState(prev => ({ ...prev, visible: false }));
    }
  };

  // Handle autocomplete selection
  const handleAutocompleteSelect = (reference: string) => {
    // Insert reference at cursor position
    const textarea = textAreaRef.current?.resizableTextArea?.textArea;
    if (textarea) {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;

      // Find the start of the current reference pattern
      const textBefore = editingContent.substring(0, start);
      const matchStart = autocompleteState.type === 'todo'
        ? textBefore.lastIndexOf('@t')
        : textBefore.lastIndexOf('@n:');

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

  // Handle clicking on task references
  const handleTodoReferenceClick = async (id: string) => {
    try {
      const response = await fetch(`http://localhost:3456/api/todos/${id}`);
      if (!response.ok) {
        message.error('TODO not found');
        return;
      }
      const todo = await response.json();
      setSelectedTodo(todo);
      setIsTodoModalVisible(true);
    } catch (error) {
      message.error('Failed to load TODO');
    }
  };

  // Handle clicking on note references
  const handleNoteReferenceClick = async (id: string) => {
    try {
      console.log('Fetching note with ID:', id);
      const url = `http://localhost:3456/api/notes/${encodeURIComponent(id)}`;
      console.log('Fetch URL:', url);
      const response = await fetch(url);
      if (!response.ok) {
        const errorText = await response.text();
        console.error('Note fetch failed:', response.status, errorText);
        message.error(`Note not found: ${response.status}`);
        return;
      }
      const note = await response.json();
      setReferenceModal({
        visible: true,
        type: 'note',
        id,
        data: note
      });
    } catch (error) {
      console.error('Failed to load note:', error);
      message.error('Failed to load note');
    }
  };

  // Build tree data for Ant Design Tree component
  const buildTreeData = (folder: Folder): any[] => {
    // Ensure folder.children exists and is an array
    if (!folder || !Array.isArray(folder.children)) {
      return [];
    }

    return folder.children.map(child => {
      return {
        title: child.name,
        key: child.id,
        icon: <FolderOutlined />,
        folderName: child.name, // Store folder name for context menu
        children: (Array.isArray(child.children) && child.children.length > 0) ? buildTreeData(child) : []
      };
    });
  };

  // Handle right-click on tree nodes
  const handleTreeRightClick = (info: any) => {
    const { event, node } = info;
    event.preventDefault();
    event.stopPropagation();

    // Don't show context menu for root folder
    if (node.key === '/') return;

    console.log('Right-click detected on folder:', node.title, 'key:', node.key);

    setFolderContextMenu({
      visible: true,
      x: event.clientX,
      y: event.clientY,
      folderId: node.key as string,
      folderName: node.folderName || node.title
    });
  };

  // Folder context menu items
  const folderMenuItems: MenuProps['items'] = [
    {
      key: 'rename',
      label: 'Rename',
      icon: <EditOutlined />,
      onClick: () => {
        console.log('Rename clicked for folder:', folderContextMenu.folderId);
        showRenameFolderModal(folderContextMenu.folderId, folderContextMenu.folderName);
        setFolderContextMenu({ ...folderContextMenu, visible: false });
      }
    },
    {
      key: 'delete',
      label: 'Delete',
      icon: <DeleteOutlined />,
      danger: true,
      onClick: () => {
        console.log('Delete clicked for folder:', folderContextMenu.folderId);
        setFolderToDelete({
          id: folderContextMenu.folderId,
          name: folderContextMenu.folderName
        });
        setIsDeleteFolderModalVisible(true);
        setFolderContextMenu({ ...folderContextMenu, visible: false });
      }
    }
  ];

  // Get notes for selected folder
  const getNotesForFolder = (folder: Folder | null, folderId: string): Note[] => {
    if (!folder) return [];

    if (folder.id === folderId) {
      return folder.notes || [];
    }

    // Ensure folder.children exists and is an array
    if (!Array.isArray(folder.children)) {
      return [];
    }

    for (const child of folder.children) {
      const notes = getNotesForFolder(child, folderId);
      if (notes.length > 0 || child.id === folderId) {
        return child.notes || [];
      }
    }

    return [];
  };

  const currentNotes = folderTree ? getNotesForFolder(folderTree, selectedFolder) : [];

  return (
    <Layout style={{ height: '100vh' }}>
      <Header className="app-header">
        <AppNavigation />
      </Header>

      <Content style={{ padding: '16px', overflow: 'hidden', height: 'calc(100vh - 64px)' }}>
        <PanelGroup
          direction="horizontal"
          style={{ height: '100%' }}
          onLayout={(sizes) => {
            setPanelSizes(sizes);
            localStorage.setItem('notes-panel-sizes', JSON.stringify(sizes));
          }}
        >
          {/* Folder Tree - Left Sidebar */}
          <Panel
            ref={folderPanelRef}
            defaultSize={panelSizes[0]}
            minSize={15}
            maxSize={40}
            collapsible
            onCollapse={() => setIsFolderPanelCollapsed(true)}
            onExpand={() => setIsFolderPanelCollapsed(false)}
          >
            <div style={{ height: '100%', display: 'flex', flexDirection: 'column', paddingRight: '8px' }}>
              <div style={{ marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Title level={5} style={{ margin: 0 }}>Folders</Title>
                <Space size="small">
                  <Tooltip title={isFolderPanelCollapsed ? "Expand" : "Collapse"}>
                    <Button
                      icon={isFolderPanelCollapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
                      size="small"
                      type="text"
                      onClick={() => {
                        if (folderPanelRef.current) {
                          if (isFolderPanelCollapsed) {
                            folderPanelRef.current.expand();
                          } else {
                            folderPanelRef.current.collapse();
                          }
                        }
                      }}
                    />
                  </Tooltip>
                  <Button
                    icon={<FolderAddOutlined />}
                    size="small"
                    onClick={() => setIsNewFolderModalVisible(true)}
                  >
                    New Folder
                  </Button>
                </Space>
              </div>
            <div style={{
              flex: 1,
              overflow: 'auto',
              background: '#fff',
              padding: '16px',
              borderRadius: '8px',
              border: '1px solid #f0f0f0'
            }}>
              {loading ? (
                <div style={{ textAlign: 'center', padding: '20px' }}>
                  <Spin />
                </div>
              ) : folderTree ? (
                <Tree
                  showIcon
                  defaultExpandAll
                  selectedKeys={[selectedFolder]}
                  onSelect={(keys) => {
                    if (keys.length > 0) {
                      setSelectedFolder(keys[0] as string);
                    }
                  }}
                  onRightClick={handleTreeRightClick}
                  treeData={[
                    {
                      title: 'Root',
                      key: '/',
                      icon: <FolderOutlined />,
                      children: buildTreeData(folderTree)
                    }
                  ]}
                />
              ) : null}
            </div>

              {/* Folder context menu */}
              {folderContextMenu.visible && (
                <Dropdown
                  menu={{ items: folderMenuItems }}
                  open={true}
                  onOpenChange={(visible) => {
                    if (!visible) {
                      setFolderContextMenu({ ...folderContextMenu, visible: false });
                    }
                  }}
                >
                  <span
                    style={{
                      position: 'fixed',
                      left: `${folderContextMenu.x}px`,
                      top: `${folderContextMenu.y}px`,
                      width: '1px',
                      height: '1px',
                      visibility: 'hidden',
                      pointerEvents: 'none'
                    }}
                  />
                </Dropdown>
              )}
            </div>
          </Panel>

          <PanelResizeHandle style={{
            width: '2px',
            background: '#d9d9d9',
            cursor: 'col-resize',
            margin: '0 4px'
          }} />

          {/* Note List - Middle Column */}
          <Panel
            ref={noteListPanelRef}
            defaultSize={panelSizes[1]}
            minSize={20}
            maxSize={50}
            collapsible
            onCollapse={() => setIsNoteListPanelCollapsed(true)}
            onExpand={() => setIsNoteListPanelCollapsed(false)}
          >
            <div style={{ height: '100%', display: 'flex', flexDirection: 'column', paddingRight: '8px' }}>
              <div style={{ marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Title level={5} style={{ margin: 0 }}>Notes</Title>
                <Space size="small">
                  <Tooltip title={isNoteListPanelCollapsed ? "Expand" : "Collapse"}>
                    <Button
                      icon={isNoteListPanelCollapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
                      size="small"
                      type="text"
                      onClick={() => {
                        if (noteListPanelRef.current) {
                          if (isNoteListPanelCollapsed) {
                            noteListPanelRef.current.expand();
                          } else {
                            noteListPanelRef.current.collapse();
                          }
                        }
                      }}
                    />
                  </Tooltip>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    size="small"
                    onClick={() => setIsNewNoteModalVisible(true)}
                  >
                    New Note
                  </Button>
                </Space>
              </div>
            <div style={{
              flex: 1,
              overflow: 'auto',
              background: '#fff',
              borderRadius: '8px',
              border: '1px solid #f0f0f0'
            }}>
              {currentNotes.length === 0 ? (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="No notes in this folder"
                  style={{ padding: '40px' }}
                />
              ) : (
                <List
                  dataSource={currentNotes}
                  renderItem={(note) => {
                    const noteMenu: MenuProps['items'] = [
                      {
                        key: 'rename',
                        label: 'Rename',
                        icon: <EditOutlined />,
                        onClick: () => showRenameNoteModal(note.id, note.title)
                      }
                    ];

                    return (
                      <Dropdown menu={{ items: noteMenu }} trigger={['contextMenu']}>
                        <List.Item
                          key={note.id}
                          style={{
                            cursor: 'pointer',
                            background: selectedNote?.id === note.id ? '#f0f7ff' : 'transparent',
                            borderLeft: selectedNote?.id === note.id ? '3px solid #1890ff' : 'none',
                            paddingLeft: selectedNote?.id === note.id ? '13px' : '16px'
                          }}
                          onClick={() => handleSelectNote(note)}
                          actions={[
                            <Popconfirm
                              title="Delete this note?"
                              onConfirm={(e) => {
                                e?.stopPropagation();
                                handleDeleteNote(note.id);
                              }}
                              okText="Yes"
                              cancelText="No"
                            >
                              <Button
                                type="text"
                                size="small"
                                danger
                                icon={<DeleteOutlined />}
                                onClick={(e) => e.stopPropagation()}
                              />
                            </Popconfirm>
                          ]}
                        >
                          <List.Item.Meta
                            avatar={<FileOutlined style={{ fontSize: '20px' }} />}
                            title={note.title}
                            description={
                              <Text type="secondary" style={{ fontSize: '12px' }}>
                                {new Date(note.updated_at).toLocaleDateString()}
                              </Text>
                            }
                          />
                        </List.Item>
                      </Dropdown>
                    );
                  }}
                />
              )}
            </div>
            </div>
          </Panel>

          <PanelResizeHandle style={{
            width: '2px',
            background: '#d9d9d9',
            cursor: 'col-resize',
            margin: '0 4px'
          }} />

          {/* Note Editor/Viewer - Right Column */}
          <Panel defaultSize={panelSizes[2]} minSize={30}>
            <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
            {selectedNote ? (
              <>
                <div style={{ marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Title level={4} style={{ margin: 0 }}>{selectedNote.title}</Title>
                    {isEditing && (
                      <Tooltip
                        title={
                          <div>
                            <strong>Cross-Reference Syntax:</strong>
                            <br />
                            • <code>@t123</code> - Link to a task
                            <br />
                            • <code>@n:note-path</code> - Link to a note
                            <br />
                            <br />
                            <em>Type @t or @n: to see autocomplete suggestions</em>
                          </div>
                        }
                        placement="right"
                      >
                        <QuestionCircleOutlined style={{ color: '#1890ff', cursor: 'help', fontSize: '16px' }} />
                      </Tooltip>
                    )}
                  </div>
                  <Space>
                    {!isEditing ? (
                      <Button icon={<EditOutlined />} onClick={handleEditNote}>
                        Edit
                      </Button>
                    ) : (
                      <>
                        <Button onClick={handleCancelEdit}>Cancel</Button>
                        <Button
                          type="primary"
                          icon={<SaveOutlined />}
                          onClick={() => handleSaveNote(false)}
                          loading={saving}
                        >
                          Save
                        </Button>
                      </>
                    )}
                  </Space>
                </div>
                <div style={{
                  flex: 1,
                  overflow: 'hidden',
                  display: 'flex',
                  gap: '16px'
                }}>
                  {isEditing ? (
                    <>
                      {/* Editor - Left Side */}
                      <div style={{
                        flex: 1,
                        overflow: 'auto',
                        background: '#fff',
                        padding: '24px',
                        borderRadius: '8px',
                        border: '1px solid #f0f0f0'
                      }}>
                        <TextArea
                          ref={textAreaRef}
                          value={editingContent}
                          onChange={handleTextChange}
                          onPaste={handlePaste}
                          style={{
                            height: '100%',
                            minHeight: '500px',
                            fontFamily: 'Monaco, Courier, monospace',
                            fontSize: '14px',
                            border: 'none',
                            padding: 0,
                            resize: 'none'
                          }}
                          placeholder="Write your markdown here..."
                        />
                      </div>

                      {/* Live Preview - Right Side */}
                      <div style={{
                        flex: 1,
                        overflow: 'auto',
                        background: '#fff',
                        padding: '24px',
                        borderRadius: '8px',
                        border: '1px solid #f0f0f0'
                      }}>
                        <div className="markdown-content">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            components={{
                              p: ({ children }) => {
                                // Check if children contains React elements (like images)
                                const hasReactElements = Array.isArray(children)
                                  ? children.some(child => typeof child === 'object' && child !== null && 'type' in child)
                                  : (typeof children === 'object' && children !== null && 'type' in children);

                                // If it contains React elements, render them directly
                                if (hasReactElements) {
                                  return <p>{children}</p>;
                                }

                                // Otherwise, process text content for cross-references
                                const content = String(children);
                                return <p><CrossReferenceRenderer
                                  content={content}
                                  onTodoClick={handleTodoReferenceClick}
                                  onNoteClick={handleNoteReferenceClick}
                                /></p>;
                              }
                            }}
                          >
                            {editingContent}
                          </ReactMarkdown>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div style={{
                      flex: 1,
                      overflow: 'auto',
                      background: '#fff',
                      padding: '24px',
                      borderRadius: '8px',
                      border: '1px solid #f0f0f0'
                    }}>
                      <div className="markdown-content">
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm]}
                          components={{
                            p: ({ children }) => {
                              // Check if children contains React elements (like images)
                              const hasReactElements = Array.isArray(children)
                                ? children.some(child => typeof child === 'object' && child !== null && 'type' in child)
                                : (typeof children === 'object' && children !== null && 'type' in children);

                              // If it contains React elements, render them directly
                              if (hasReactElements) {
                                return <p>{children}</p>;
                              }

                              // Otherwise, process text content for cross-references
                              const content = String(children);
                              return <p><CrossReferenceRenderer
                                content={content}
                                onTodoClick={handleTodoReferenceClick}
                                onNoteClick={handleNoteReferenceClick}
                              /></p>;
                            }
                          }}
                        >
                          {selectedNote.content}
                        </ReactMarkdown>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Select a note to view or edit"
                style={{ marginTop: '100px' }}
              />
            )}
            </div>
          </Panel>
        </PanelGroup>
      </Content>

      {/* New Note Modal */}
      <Modal
        title="Create New Note"
        open={isNewNoteModalVisible}
        onCancel={() => {
          setIsNewNoteModalVisible(false);
          newNoteForm.resetFields();
        }}
        footer={null}
      >
        <Form form={newNoteForm} onFinish={handleCreateNote} layout="vertical">
          <Form.Item
            name="title"
            label="Note Title"
            rules={[{ required: true, message: 'Please enter a note title' }]}
          >
            <Input placeholder="Enter note title" />
          </Form.Item>
          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">
                Create Note
              </Button>
              <Button
                onClick={() => {
                  setIsNewNoteModalVisible(false);
                  newNoteForm.resetFields();
                }}
              >
                Cancel
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* New Folder Modal */}
      <Modal
        title="Create New Folder"
        open={isNewFolderModalVisible}
        onCancel={() => {
          setIsNewFolderModalVisible(false);
          newFolderForm.resetFields();
        }}
        footer={null}
      >
        <Form form={newFolderForm} onFinish={handleCreateFolder} layout="vertical">
          <Form.Item
            name="name"
            label="Folder Name"
            rules={[{ required: true, message: 'Please enter a folder name' }]}
          >
            <Input placeholder="Enter folder name" />
          </Form.Item>
          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">
                Create Folder
              </Button>
              <Button
                onClick={() => {
                  setIsNewFolderModalVisible(false);
                  newFolderForm.resetFields();
                }}
              >
                Cancel
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* Rename Note Modal */}
      <Modal
        title="Rename Note"
        open={isRenameNoteModalVisible}
        onCancel={() => {
          setIsRenameNoteModalVisible(false);
          setRenameNoteId(null);
          renameNoteForm.resetFields();
        }}
        footer={null}
      >
        <Form form={renameNoteForm} onFinish={handleRenameNote} layout="vertical">
          <Form.Item
            name="title"
            label="Note Title"
            rules={[{ required: true, message: 'Please enter a note title' }]}
          >
            <Input placeholder="Enter note title" />
          </Form.Item>
          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">
                Rename
              </Button>
              <Button
                onClick={() => {
                  setIsRenameNoteModalVisible(false);
                  setRenameNoteId(null);
                  renameNoteForm.resetFields();
                }}
              >
                Cancel
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* Rename Folder Modal */}
      <Modal
        title="Rename Folder"
        open={isRenameFolderModalVisible}
        onCancel={() => {
          setIsRenameFolderModalVisible(false);
          setRenameFolderId(null);
          renameFolderForm.resetFields();
        }}
        footer={null}
      >
        <Form form={renameFolderForm} onFinish={handleRenameFolder} layout="vertical">
          <Form.Item
            name="name"
            label="Folder Name"
            rules={[{ required: true, message: 'Please enter a folder name' }]}
          >
            <Input placeholder="Enter folder name" />
          </Form.Item>
          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">
                Rename
              </Button>
              <Button
                onClick={() => {
                  setIsRenameFolderModalVisible(false);
                  setRenameFolderId(null);
                  renameFolderForm.resetFields();
                }}
              >
                Cancel
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* Reference Autocomplete */}
      <ReferenceAutocomplete
        visible={autocompleteState.visible}
        position={autocompleteState.position}
        type={autocompleteState.type || 'note'}
        query={autocompleteState.query}
        onSelect={handleAutocompleteSelect}
        onClose={() => setAutocompleteState(prev => ({ ...prev, visible: false }))}
      />

      {/* Unsaved Changes Modal */}
      <Modal
        title="Unsaved Changes"
        open={isUnsavedChangesModalVisible}
        onOk={() => {
          if (pendingNote) {
            setSelectedNote(pendingNote);
            setEditingContent(pendingNote.content);
            setIsEditing(false);
            setPendingNote(null);
            setIsUnsavedChangesModalVisible(false);
          }
        }}
        onCancel={() => {
          setPendingNote(null);
          setIsUnsavedChangesModalVisible(false);
        }}
        okText="Discard Changes"
        okButtonProps={{ danger: true }}
        cancelText="Keep Editing"
      >
        <p>You have unsaved changes. Do you want to discard them?</p>
      </Modal>

      {/* Delete Folder Confirmation Modal */}
      <Modal
        title="Delete Folder"
        open={isDeleteFolderModalVisible}
        onOk={() => {
          if (folderToDelete) {
            handleDeleteFolder(folderToDelete.id);
            setIsDeleteFolderModalVisible(false);
            setFolderToDelete(null);
          }
        }}
        onCancel={() => {
          setIsDeleteFolderModalVisible(false);
          setFolderToDelete(null);
        }}
        okText="Delete"
        okButtonProps={{ danger: true }}
        cancelText="Cancel"
      >
        <p>Are you sure you want to delete "{folderToDelete?.name}" and all its contents?</p>
      </Modal>

      {/* Search Modal */}
      <Modal
        title={
          <Space>
            <SearchOutlined />
            <span>Search Notes (Cmd/Ctrl+P)</span>
          </Space>
        }
        open={isSearchModalVisible}
        onCancel={() => {
          setIsSearchModalVisible(false);
          setSearchQuery('');
          setSelectedSearchIndex(0);
        }}
        footer={null}
        width={600}
      >
        <Input
          prefix={<SearchOutlined />}
          placeholder="Search by title or content..."
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setSelectedSearchIndex(0);
          }}
          onKeyDown={(e) => handleSearchKeyDown(e, filterNotes(searchQuery))}
          autoFocus
          style={{ marginBottom: '16px' }}
        />

        <div style={{ maxHeight: '400px', overflow: 'auto' }}>
          {filterNotes(searchQuery).length === 0 ? (
            <Empty description="No notes found" />
          ) : (
            <List
              dataSource={filterNotes(searchQuery)}
              renderItem={(note, index) => (
                <List.Item
                  key={note.id}
                  onClick={() => handleSelectSearchResult(note)}
                  style={{
                    cursor: 'pointer',
                    background: index === selectedSearchIndex ? '#e6f7ff' : 'transparent',
                    borderRadius: '4px',
                    padding: '12px'
                  }}
                  onMouseEnter={() => setSelectedSearchIndex(index)}
                >
                  <List.Item.Meta
                    avatar={<FileOutlined style={{ fontSize: '20px' }} />}
                    title={note.title}
                    description={
                      <div>
                        <Text type="secondary" style={{ fontSize: '12px' }}>
                          {note.folder === '/' ? 'Root' : note.folder} • {new Date(note.updated_at).toLocaleDateString()}
                        </Text>
                        <br />
                        <Text type="secondary" style={{ fontSize: '12px' }} ellipsis>
                          {note.content.substring(0, 100)}...
                        </Text>
                      </div>
                    }
                  />
                </List.Item>
              )}
            />
          )}
        </div>

        <div style={{ marginTop: '16px', padding: '8px', background: '#f5f5f5', borderRadius: '4px' }}>
          <Text type="secondary" style={{ fontSize: '12px' }}>
            <strong>Tip:</strong> Use ↑↓ arrows to navigate, Enter to select, Esc to close
          </Text>
        </div>
      </Modal>

      {/* Reference Modal */}
      <Modal
        title={referenceModal.type === 'note' ? referenceModal.data?.title : `TODO #${referenceModal.id}`}
        open={referenceModal.visible}
        onCancel={() => setReferenceModal({ visible: false, type: null, id: null, data: null })}
        width={700}
        footer={[
          <Button key="close" onClick={() => setReferenceModal({ visible: false, type: null, id: null, data: null })}>
            Close
          </Button>
        ]}
      >
        {referenceModal.type === 'note' && referenceModal.data && (
          <div className="markdown-content">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                p: ({ children }) => {
                  const content = String(children);
                  return <p><CrossReferenceRenderer
                    content={content}
                    onTodoClick={handleTodoReferenceClick}
                    onNoteClick={handleNoteReferenceClick}
                  /></p>;
                }
              }}
            >
              {referenceModal.data.content}
            </ReactMarkdown>
          </div>
        )}
      </Modal>

      {/* TODO Details Modal */}
      {selectedTodo && (
        <TaskDetailsModal
          todo={selectedTodo}
          visible={isTodoModalVisible}
          categories={categories}
          onClose={() => {
            setIsTodoModalVisible(false);
            setSelectedTodo(null);
          }}
          onSave={async (id: number, updates: Partial<Todo>) => {
            try {
              const response = await fetch(`http://localhost:3456/api/todos/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updates)
              });
              if (!response.ok) {
                throw new Error('Failed to update todo');
              }
              message.success('Todo updated successfully');
              setIsTodoModalVisible(false);
              setSelectedTodo(null);
            } catch (error) {
              console.error('Failed to update todo:', error);
              message.error('Failed to update todo');
            }
          }}
          onDelete={async (id: number) => {
            try {
              const response = await fetch(`http://localhost:3456/api/todos/${id}`, {
                method: 'DELETE'
              });
              if (!response.ok) {
                throw new Error('Failed to delete todo');
              }
              message.success('Todo deleted successfully');
              setIsTodoModalVisible(false);
              setSelectedTodo(null);
            } catch (error) {
              console.error('Failed to delete todo:', error);
              message.error('Failed to delete todo');
            }
          }}
        />
      )}

      {/* Persistent status bar - only show when editing */}
      {isEditing && selectedNote && (
        <div
          style={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            height: '24px',
            background: 'rgba(250, 250, 250, 0.95)',
            backdropFilter: 'blur(8px)',
            borderTop: '1px solid rgba(0, 0, 0, 0.06)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            zIndex: 999,
            transition: 'opacity 0.3s ease-in-out',
            opacity: autoSaveStatus === 'idle' ? 0.6 : 1
          }}
        >
          <Space size="small">
            {autoSaveStatus === 'typing' && (
              <>
                <Text type="secondary" style={{ fontSize: '11px', color: '#999' }}>
                  Unsaved changes
                </Text>
              </>
            )}
            {autoSaveStatus === 'saving' && (
              <>
                <LoadingOutlined style={{ fontSize: '11px', color: '#1890ff' }} />
                <Text style={{ fontSize: '11px', color: '#1890ff' }}>
                  Saving...
                </Text>
              </>
            )}
            {autoSaveStatus === 'saved' && lastSavedTime && (
              <>
                <CheckCircleOutlined style={{ fontSize: '11px', color: '#52c41a' }} />
                <Text style={{ fontSize: '11px', color: '#52c41a' }}>
                  All changes saved
                </Text>
              </>
            )}
          </Space>
        </div>
      )}
    </Layout>
  );
}

export default function NotesView() {
  return (
    <App>
      <NotesViewContent />
    </App>
  );
}
