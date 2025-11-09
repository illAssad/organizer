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
import { useEdgeDetection } from './hooks/useEdgeDetection';

function App() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { isNearLeftEdge } = useEdgeDetection({ edgeSize: 30, debounceMs: 0 });

  return (
    <AntdApp>
      <NotificationNotch
        visible={isNearLeftEdge && !drawerOpen}
        onClick={() => setDrawerOpen(true)}
      />
      <NotificationDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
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
    </AntdApp>
  );
}

export default App;
