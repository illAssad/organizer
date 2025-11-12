import { useState } from 'react';
import { Routes, Route } from 'react-router-dom';
import { App as AntdApp } from 'antd';
import Main from './pages/Main';
import Settings from './pages/Settings';
import Chat from './pages/Chat';
import Popup from './pages/Popup';
import TimelineView from './pages/TimelineView';
import CompletedView from './pages/CompletedView';
import ArchivedView from './pages/ArchivedView';
import TodaysPlate from './pages/TodaysPlate';
import Metrics from './pages/Metrics';
import NotesView from './pages/NotesView';
import Calendar from './pages/Calendar';
import NotificationNotch from './components/NotificationNotch';
import NotificationDrawer from './components/NotificationDrawer';
import CommandPalette from './components/CommandPalette';
import { HotkeysProvider } from './contexts/HotkeysContext';
import { useEdgeDetection } from './hooks/useEdgeDetection';

function App() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [commandPaletteVisible, setCommandPaletteVisible] = useState(false);
  const { isNearLeftEdge } = useEdgeDetection({ edgeSize: 30, debounceMs: 0 });

  const handleCommandPaletteOpen = () => {
    setCommandPaletteVisible(true);
  };

  const handleCommandPaletteClose = () => {
    setCommandPaletteVisible(false);
  };

  // These handlers will be passed to CommandPalette for creating todos/metrics
  const handleNewTodo = () => {
    setCommandPaletteVisible(false);
    // Navigate to main and trigger new todo modal via custom event
    window.dispatchEvent(new CustomEvent('open-new-todo-modal'));
    // Navigate to main if not already there
    if (window.location.hash !== '#/') {
      window.location.hash = '#/';
    }
  };

  const handleRecordMetric = () => {
    // This will be implemented in Metrics.tsx, for now just close palette
    setCommandPaletteVisible(false);
    // Navigate to metrics
    window.location.hash = '#/metrics';
  };

  const handleSearchFocus = () => {
    // Focus search input if available
    const searchInput = document.querySelector('input[placeholder*="Search"]') as HTMLInputElement;
    if (searchInput) {
      searchInput.focus();
    }
  };

  return (
    <AntdApp>
      <HotkeysProvider
        onCommandPaletteOpen={handleCommandPaletteOpen}
        onNewTodo={handleNewTodo}
        onSearchFocus={handleSearchFocus}
      >
        <NotificationNotch
          visible={isNearLeftEdge && !drawerOpen}
          onClick={() => setDrawerOpen(true)}
        />
        <NotificationDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
        />

        <CommandPalette
          visible={commandPaletteVisible}
          onClose={handleCommandPaletteClose}
          onNewTodo={handleNewTodo}
          onRecordMetric={handleRecordMetric}
        />

        <Routes>
          <Route path="/" element={<Main />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/popup" element={<Popup />} />
          <Route path="/timeline" element={<TimelineView />} />
          <Route path="/completed" element={<CompletedView />} />
          <Route path="/archived" element={<ArchivedView />} />
          <Route path="/plate" element={<TodaysPlate />} />
          <Route path="/metrics" element={<Metrics />} />
          <Route path="/notes" element={<NotesView />} />
          <Route path="/calendar" element={<Calendar />} />
        </Routes>
      </HotkeysProvider>
    </AntdApp>
  );
}

export default App;
