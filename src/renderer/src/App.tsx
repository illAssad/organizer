import { Routes, Route } from 'react-router-dom';
import Main from './pages/Main';
import Settings from './pages/Settings';
import Chat from './pages/Chat';
import Popup from './pages/Popup';
import TimelineView from './pages/TimelineView';
import CompletedView from './pages/CompletedView';
import ArchivedView from './pages/ArchivedView';
import TodaysPlate from './pages/TodaysPlate';

function App() {
  return (
    <Routes>
      <Route path="/" element={<Main />} />
      <Route path="/settings" element={<Settings />} />
      <Route path="/chat" element={<Chat />} />
      <Route path="/popup" element={<Popup />} />
      <Route path="/timeline" element={<TimelineView />} />
      <Route path="/completed" element={<CompletedView />} />
      <Route path="/archived" element={<ArchivedView />} />
      <Route path="/plate" element={<TodaysPlate />} />
    </Routes>
  );
}

export default App;
