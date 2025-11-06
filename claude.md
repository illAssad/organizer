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
