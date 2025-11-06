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
import Notifications from './pages/Notifications';

function App() {
  return (
    <AntdApp>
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
        <Route path="/notifications" element={<Notifications />} />
      </Routes>
    </AntdApp>
  );
}

export default App;
