# Claude Context for Sticky Todo App

This document contains important context and best practices for working with this codebase.

## Critical React 19 Compatibility Issues

### ⚠️ Ant Design Static Methods DON'T WORK with React 19

**Problem:**
- Ant Design v5 officially supports React 16-18 only
- Static methods like `Modal.confirm()`, `message.success()`, `message.error()`, `notification.open()`, etc. **DO NOT WORK** properly in React 19
- You will see console warnings like: `[antd: Modal] Static function can not consume context like dynamic theme. Please use 'App' component instead.`
- For modals: The code will run without errors, but **no modal will appear on screen**
- For messages: They may appear but won't respect theme/context

**Solution:**

#### For Modals - Use Controlled Components
Always use controlled modals with state management instead of static methods:

```typescript
// ❌ WRONG - This won't work in React 19
Modal.confirm({
  title: 'Delete Item?',
  content: 'Are you sure?',
  onOk: () => handleDelete(id)
});

// ✅ CORRECT - Use controlled modals with state
const [isDeleteModalVisible, setIsDeleteModalVisible] = useState(false);
const [itemToDelete, setItemToDelete] = useState<{id: string, name: string} | null>(null);

// In your onClick handler:
onClick: () => {
  setItemToDelete({ id: item.id, name: item.name });
  setIsDeleteModalVisible(true);
}

// In your JSX:
<Modal
  title="Delete Item"
  open={isDeleteModalVisible}
  onOk={() => {
    if (itemToDelete) {
      handleDelete(itemToDelete.id);
      setIsDeleteModalVisible(false);
      setItemToDelete(null);
    }
  }}
  onCancel={() => {
    setIsDeleteModalVisible(false);
    setItemToDelete(null);
  }}
  okText="Delete"
  okButtonProps={{ danger: true }}
  cancelText="Cancel"
>
  <p>Are you sure you want to delete "{itemToDelete?.name}"?</p>
</Modal>
```

#### For Messages - Use App Component Hook
Always use the `useApp()` hook from the App component:

```typescript
// ❌ WRONG - Static import won't work properly in React 19
import { message } from 'antd';
message.success('Success!');

// ✅ CORRECT - Use App component and hook
import { App } from 'antd';

function MyComponent() {
  const { message } = App.useApp();

  const handleSuccess = () => {
    message.success('Success!');
  };

  return <button onClick={handleSuccess}>Click me</button>;
}

// Wrap your component with App
export default function MyPage() {
  return (
    <App>
      <MyComponent />
    </App>
  );
}
```

### Implementation Checklist

When adding any confirmation dialog:

1. **Add state variables:**
   ```typescript
   const [isModalVisible, setIsModalVisible] = useState(false);
   const [itemData, setItemData] = useState<ItemType | null>(null);
   ```

2. **Update trigger handler:**
   ```typescript
   onClick: () => {
     setItemData(item);
     setIsModalVisible(true);
   }
   ```

3. **Add controlled Modal component:**
   ```typescript
   <Modal
     title="Your Title"
     open={isModalVisible}
     onOk={() => {
       if (itemData) {
         handleAction(itemData.id);
         setIsModalVisible(false);
         setItemData(null);
       }
     }}
     onCancel={() => {
       setIsModalVisible(false);
       setItemData(null);
     }}
   >
     {/* Modal content */}
   </Modal>
   ```

4. **Always reset state in both onOk and onCancel**

## Other Important Notes

### CORS Configuration
- The main process API server runs on `http://localhost:3456`
- CORS is configured to allow: GET, POST, PUT, DELETE, PATCH, OPTIONS
- Location: `/Users/nemo/Desktop/todo/sticky-todo-app/src/main/api/server.ts:20`

### File Structure
- Main process: `src/main/`
- Renderer process: `src/renderer/`
- Notes service: `src/main/services/notes.ts`
- API routes: `src/main/api/server.ts`

### Notes Storage
- Notes are stored as `.txt` files in the user data directory
- Images are stored in a `notes/images/` subdirectory
- File paths are converted to IDs using relative paths

### Common Pitfalls
1. **Always use controlled modals** - Never use Modal.confirm(), Modal.warning(), etc.
2. **Remember to add CORS methods** - If adding new HTTP methods, update CORS config
3. **Error handling** - Always parse JSON errors from API responses
4. **State cleanup** - Reset modal state in both onOk and onCancel handlers

## Debugging and Logging

### File-Based Logging System

The app uses a file-based logging system that automatically rotates logs and cleans up old files. This is essential for debugging issues, especially for sync and notification problems.

**Log Location:**
- macOS: `~/Library/Application Support/sticky-todo-app/logs/`
- Windows: `%APPDATA%/sticky-todo-app/logs/`
- Linux: `~/.config/sticky-todo-app/logs/`

**Log Files:**
- Named with timestamp: `YYYY-MM-DD_HH-mm-ss.txt`
- New file created every 10 minutes (configurable)
- Files older than 2 weeks are automatically deleted
- Format: `[timestamp] [component] [todoId] [level] message`

**Example Log Entry:**
```
[2025-11-09 15:30:45.123] [CalendarSync] [Todo#32] [INFO] Creating Google Calendar event
[2025-11-09 15:30:46.456] [Notification] [Todo#45] [INFO] Scheduled 24h notification at 2025-11-10T15:30:00.000Z
[2025-11-09 15:30:47.789] [CalendarSync] [System] [ERROR] Failed to sync - Context: {"action":"sync_todo"}
```

### How to Investigate Bugs Using Logs

When investigating bugs (especially duplicate tasks, sync issues, or notification problems):

1. **Locate the logs directory** (see paths above)
2. **Open the most recent log file** - named with current date/time
3. **Search for the specific todo ID** or search for error patterns:
   - Search for `[ERROR]` to find all errors
   - Search for `[Todo#X]` to see all actions for a specific todo
   - Search for `[CalendarSync]` to see sync operations
   - Search for `[Notification]` to see notification scheduling

4. **Common investigation patterns:**
   - **Duplicate tasks**: Search for "Creating Google items" for the same todo ID multiple times
   - **Missing notifications**: Search for "Scheduled" and check if notifications were created
   - **Sync failures**: Look for ERROR entries with "sync" in the message
   - **Race conditions**: Look for rapid sequences of the same operation

### Using LoggingService in Code

Always use the LoggingService instead of `console.log` for debugging main process operations:

```typescript
// Import at top of file
import { getLoggingService } from './services/loggingService';

// Get logger instance
const logger = getLoggingService();

// Log different types of events
logger.logNotification(todoId, 'Scheduled 24h notification', { time: scheduledTime });
logger.logSync(todoId, 'Creating Google Calendar event', { eventId });
logger.logDatabase('Updated todos table', { rowsAffected: 5 });
logger.logError('ComponentName', error, { action: 'operation_name', context: additionalInfo });
logger.logWarning('ComponentName', todoId, 'Warning message', { details });
logger.logTodoUpdate(todoId, ['title', 'due_date'], { oldValue, newValue });
```

**When to use each method:**
- `logNotification()` - Notification scheduling, sending, or deletion
- `logSync()` - Google Calendar/Tasks sync operations
- `logDatabase()` - Database operations (migrations, bulk updates)
- `logError()` - Errors and exceptions
- `logWarning()` - Non-fatal issues
- `logTodoUpdate()` - Todo field updates

**Best Practices:**
- Include the `todoId` when the operation relates to a specific todo
- Use `null` for system-wide operations (e.g., app startup, migrations)
- Add details object for context (IDs, counts, states)
- Keep messages concise but informative
- Log both start and completion of multi-step operations
- Always log errors with full context

### What Gets Logged

The following operations are automatically logged:

1. **Google Calendar Sync:**
   - Sync start/completion with results
   - Creating/updating/deleting events and tasks
   - Mapping creation/updates
   - Idempotency checks
   - Cleanup operations
   - All errors with full context

2. **Notifications:**
   - Deletion of existing notifications
   - Scheduling of new notifications
   - Count of scheduled notifications per todo

3. **Database Operations:**
   - Migrations (when they run)
   - Bulk operations
   - Schema changes

4. **Errors:**
   - All caught exceptions with stack traces
   - API failures
   - Network errors
   - Database errors

### Reading Logs for Common Issues

**Issue: "Got 101 notifications for 1 item"**
1. Search for the todo ID: `[Todo#X]`
2. Look for lines with "Deleted X existing notifications"
3. Check if deletion count is always higher than expected
4. Look for multiple "Scheduled" entries without corresponding "Deleted" entries

**Issue: "Duplicate tasks in Google Calendar"**
1. Search for "Creating Google items for todo X"
2. Check if it appears multiple times
3. Look for "idempotency check" messages
4. Check for "Cleaning up orphaned" messages (indicates cleanup after failure)
5. Look for UNIQUE constraint errors (indicates prevented duplication)

**Issue: "Sync failures"**
1. Search for `[ERROR]` entries
2. Look at the Context field for operation details
3. Check for network-related errors
4. Look for "partial failure" or "cleanup" messages

### Console vs File Logging

**Keep in console.log for:**
- App startup messages (so user sees app is initializing)
- Critical user-facing errors
- Development debugging in renderer process

**Use file logging for:**
- All main process operations
- Sync operations
- Notification scheduling
- Database operations
- Background tasks
- Any operation that might be called frequently
