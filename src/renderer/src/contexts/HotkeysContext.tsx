import React, { createContext, useContext, ReactNode } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useNavigate } from 'react-router-dom';
import { useGetHotkeysQuery, HotkeySetting } from '../store/api';

interface HotkeysContextValue {
  hotkeys: HotkeySetting[];
  isLoading: boolean;
  getHotkey: (action: string) => HotkeySetting | undefined;
}

const HotkeysContext = createContext<HotkeysContextValue | undefined>(undefined);

export function useHotkeysContext() {
  const context = useContext(HotkeysContext);
  if (!context) {
    throw new Error('useHotkeysContext must be used within HotkeysProvider');
  }
  return context;
}

interface HotkeysProviderProps {
  children: ReactNode;
  onCommandPaletteOpen?: () => void;
  onNewTodo?: () => void;
  onSearchFocus?: () => void;
}

export function HotkeysProvider({
  children,
  onCommandPaletteOpen,
  onNewTodo,
  onSearchFocus,
}: HotkeysProviderProps) {
  const { data: hotkeys = [], isLoading } = useGetHotkeysQuery();
  const navigate = useNavigate();

  // Helper function to get a hotkey by action
  const getHotkey = (action: string): HotkeySetting | undefined => {
    return hotkeys.find((hk) => hk.action === action && hk.enabled);
  };

  // Helper function to normalize hotkey (replace 'mod' with platform-specific key)
  const normalizeHotkey = (hotkey: string): string => {
    const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
    return hotkey.replace('mod', isMac ? 'meta' : 'ctrl');
  };

  // Helper function to check if hotkeys should be disabled (when typing in inputs)
  const shouldDisableHotkeys = (): boolean => {
    const activeElement = document.activeElement;
    if (!activeElement) return false;

    const tagName = activeElement.tagName.toLowerCase();
    const isFormElement = ['input', 'textarea', 'select'].includes(tagName);
    const isContentEditable = activeElement.getAttribute('contenteditable') === 'true';
    const hasTextRole = activeElement.getAttribute('role') === 'textbox';

    return isFormElement || isContentEditable || hasTextRole;
  };

  // Navigation hotkeys
  const navigationHotkeys = [
    { action: 'navigate_main', path: '/' },
    { action: 'navigate_plate', path: '/plate' },
    { action: 'navigate_calendar', path: '/calendar' },
    { action: 'navigate_timeline', path: '/timeline' },
    { action: 'navigate_metrics', path: '/metrics' },
    { action: 'navigate_notes', path: '/notes' },
    { action: 'navigate_completed', path: '/completed' },
    { action: 'navigate_archived', path: '/archived' },
    { action: 'navigate_settings', path: '/settings' },
  ];

  // Register navigation hotkeys - always call hooks in the same order
  const mainHotkey = getHotkey('navigate_main');
  useHotkeys(
    mainHotkey ? normalizeHotkey(mainHotkey.hotkey) : '',
    (e) => {
      if (shouldDisableHotkeys()) return;
      e.preventDefault();
      navigate('/');
    },
    { enabled: !!mainHotkey },
    [navigate]
  );

  const plateHotkey = getHotkey('navigate_plate');
  useHotkeys(
    plateHotkey ? normalizeHotkey(plateHotkey.hotkey) : '',
    (e) => {
      if (shouldDisableHotkeys()) return;
      e.preventDefault();
      navigate('/plate');
    },
    { enabled: !!plateHotkey },
    [navigate]
  );

  const calendarHotkey = getHotkey('navigate_calendar');
  useHotkeys(
    calendarHotkey ? normalizeHotkey(calendarHotkey.hotkey) : '',
    (e) => {
      if (shouldDisableHotkeys()) return;
      e.preventDefault();
      navigate('/calendar');
    },
    { enabled: !!calendarHotkey },
    [navigate]
  );

  const timelineHotkey = getHotkey('navigate_timeline');
  useHotkeys(
    timelineHotkey ? normalizeHotkey(timelineHotkey.hotkey) : '',
    (e) => {
      if (shouldDisableHotkeys()) return;
      e.preventDefault();
      navigate('/timeline');
    },
    { enabled: !!timelineHotkey },
    [navigate]
  );

  const metricsHotkey = getHotkey('navigate_metrics');
  useHotkeys(
    metricsHotkey ? normalizeHotkey(metricsHotkey.hotkey) : '',
    (e) => {
      if (shouldDisableHotkeys()) return;
      e.preventDefault();
      navigate('/metrics');
    },
    { enabled: !!metricsHotkey },
    [navigate]
  );

  const notesHotkey = getHotkey('navigate_notes');
  useHotkeys(
    notesHotkey ? normalizeHotkey(notesHotkey.hotkey) : '',
    (e) => {
      if (shouldDisableHotkeys()) return;
      e.preventDefault();
      navigate('/notes');
    },
    { enabled: !!notesHotkey },
    [navigate]
  );

  const completedHotkey = getHotkey('navigate_completed');
  useHotkeys(
    completedHotkey ? normalizeHotkey(completedHotkey.hotkey) : '',
    (e) => {
      if (shouldDisableHotkeys()) return;
      e.preventDefault();
      navigate('/completed');
    },
    { enabled: !!completedHotkey },
    [navigate]
  );

  const archivedHotkey = getHotkey('navigate_archived');
  useHotkeys(
    archivedHotkey ? normalizeHotkey(archivedHotkey.hotkey) : '',
    (e) => {
      if (shouldDisableHotkeys()) return;
      e.preventDefault();
      navigate('/archived');
    },
    { enabled: !!archivedHotkey },
    [navigate]
  );

  const settingsHotkey = getHotkey('navigate_settings');
  useHotkeys(
    settingsHotkey ? normalizeHotkey(settingsHotkey.hotkey) : '',
    (e) => {
      if (shouldDisableHotkeys()) return;
      e.preventDefault();
      navigate('/settings');
    },
    { enabled: !!settingsHotkey },
    [navigate]
  );

  // Command Palette hotkey
  const commandPaletteHotkey = getHotkey('open_command_palette');
  useHotkeys(
    commandPaletteHotkey ? normalizeHotkey(commandPaletteHotkey.hotkey) : '',
    (e) => {
      if (shouldDisableHotkeys()) return;
      e.preventDefault();
      if (onCommandPaletteOpen) onCommandPaletteOpen();
    },
    { enabled: !!commandPaletteHotkey && !!onCommandPaletteOpen },
    [onCommandPaletteOpen]
  );

  // New Todo hotkey
  const newTodoHotkey = getHotkey('new_todo');
  useHotkeys(
    newTodoHotkey ? normalizeHotkey(newTodoHotkey.hotkey) : '',
    (e) => {
      if (shouldDisableHotkeys()) return;
      e.preventDefault();
      if (onNewTodo) onNewTodo();
    },
    { enabled: !!newTodoHotkey && !!onNewTodo },
    [onNewTodo]
  );

  // Search Focus hotkey
  const searchFocusHotkey = getHotkey('focus_search');
  useHotkeys(
    searchFocusHotkey ? normalizeHotkey(searchFocusHotkey.hotkey) : '',
    (e) => {
      if (shouldDisableHotkeys()) return;
      e.preventDefault();
      if (onSearchFocus) onSearchFocus();
    },
    { enabled: !!searchFocusHotkey && !!onSearchFocus },
    [onSearchFocus]
  );

  const contextValue: HotkeysContextValue = {
    hotkeys,
    isLoading,
    getHotkey,
  };

  return (
    <HotkeysContext.Provider value={contextValue}>
      {children}
    </HotkeysContext.Provider>
  );
}
