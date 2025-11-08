# Claude Prompt Analysis - Critical Issues Found

## Problems Identified from Your Chat

### 1. **Claude Only Created 1 Task Instead of 3**
**What Happened:**
- You requested: "create the following items for me" with 3 numbered tasks
- Claude only created the first one ("Message Mani about PT")

**Root Cause:**
The system prompt lacks **explicit instructions for detecting and parsing lists**. While it says:
```
"IMPORTANT: Use the EXACT task titles and descriptions from the user's message. When the user provides a bulleted or numbered list of tasks, extract each one and create it exactly as written."
```

It never explains **HOW** to detect a list. Claude needs:
- ✅ Clear pattern matching rules: "If you see `1. 2. 3.` or `- - -` format, this is a list"
- ✅ Explicit instruction: "Count the number of items in the list"
- ✅ Decision tree: "If list has 2+ items, use `create_multiple_todos` NOT `create_todo`"
- ✅ Examples showing list parsing

**What's Missing:**
```
When the user provides multiple tasks in a numbered or bulleted list format:
1. Count how many distinct tasks are in the list
2. If 2 or more tasks, use create_multiple_todos
3. Extract EACH numbered/bulleted item as a separate task
4. Parse each line for: title, due date, priority indicators
```

---

### 2. **Claude Hallucinated Completely Different Tasks**
**What Happened:**
- When you said "there's 3 items I wanted"
- Claude created: "Check prescription refill", "Deposit paycheck", "Review budget"
- These were COMPLETELY MADE UP - not from your original message!

**Root Cause:**
**THE CONVERSATION IS SINGLE-TURN** - Each API call only sends the current user message + todo context.

Looking at `/Users/nemo/Desktop/todo/sticky-todo-app/src/main/main.ts:644-649`:
```typescript
messages: [
  {
    role: 'user',
    content: prompt + contextMessage  // Only current message!
  }
]
```

**The Problem:**
- Message 1: "create the following items... 1. Message Mani 2. Use up credits 3. Apply for CC"
- Message 2: "there's 3 items I wanted"
- Claude sees ONLY Message 2 + todo list (which is empty)
- Claude has NO ACCESS to Message 1 where you listed the tasks
- So it invents example tasks!

**Solution Required:**
Implement **conversation history**:
```typescript
// Store message history
const conversationHistory = [];

// Build messages array
messages: [
  ...conversationHistory.map(msg => ({
    role: msg.role,
    content: msg.content
  })),
  {
    role: 'user',
    content: prompt + contextMessage
  }
]
```

---

### 3. **Due Date Parsing is Completely Broken**
**What Happened:**
- "due on Nov 18th" → Became Nov 17 at 7PM (WRONG DATE!)
- "due tomorrow at 5PM" → Became tomorrow at 12PM (WRONG TIME!)

**Root Cause:**
The prompt has **ZERO instructions on date/time parsing**. It only says:
```
"If the user mentions a timeframe, convert it to a due_date automatically"
```

But provides **NO guidance on**:
- How to calculate "tomorrow" (current date + 1 day)
- How to parse "noon" (12:00 PM)
- How to parse "5PM" (17:00:00)
- How to parse "Nov 18th" (which year? 2024 or 2025?)
- What timezone to use
- What to do when no time is specified (default to midnight? end of day?)

**Current Date in Prompt:**
Looking at line 377-386, the current date IS provided:
```typescript
const currentDateTime = now.toLocaleString('en-US', {
  weekday: 'long',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  hour12: true
});
// e.g., "Thursday, November 7, 2024, 11:21 AM"
```

**What's Missing:**
The prompt needs **detailed date parsing rules** like:

```
DATE/TIME PARSING RULES - FOLLOW EXACTLY:

Current date/time: ${currentDateTime}

1. **Relative Dates:**
   - "today" → Use current date at specified time (or 5:00 PM if no time given)
   - "tomorrow" → Add 1 day to current date
   - "next Monday" → Find next occurrence of Monday
   - "in 3 days" → Add 3 days to current date

2. **Time Parsing:**
   - "noon" → 12:00 PM (12:00:00)
   - "5PM" or "5 PM" → 17:00:00
   - "5:30 PM" → 17:30:00
   - If NO time specified → Use end of day (11:59:59 PM)

3. **Month/Day Parsing:**
   - "Nov 18" or "November 18" → Use November 18 of CURRENT YEAR if future, NEXT YEAR if past
   - "Nov 18th" → Same as above
   - Always use CURRENT YEAR as default unless date would be in the past

4. **ISO Format Requirements:**
   - Must be: "YYYY-MM-DDTHH:MM:SS"
   - Example: "2024-11-08T12:00:00" for tomorrow at noon
   - Example: "2024-11-18T23:59:59" for Nov 18 (no time specified)

5. **Validation:**
   - ALWAYS calculate dates relative to: ${currentDateTime}
   - Double-check your date math before using the tool

EXAMPLES (assuming today is November 7, 2024, 11:21 AM):
- "due tomorrow at noon" → "2024-11-08T12:00:00"
- "due tomorrow at 5PM" → "2024-11-08T17:00:00"
- "due on Nov 18th" → "2024-11-18T23:59:59"
- "due today at 3PM" → "2024-11-07T15:00:00"
```

---

### 4. **Chat Panel Closes After Approval**
**Issue:** You mentioned "stop closing the chat everytime i approve & execute"

**Investigation Needed:**
The `handleToolApprove` function in `ChatPanel.tsx:402-458` does NOT call `onClose()`.

Possible causes:
1. There might be auto-close logic in `ToolApprovalCard` component
2. Parent component might be closing the chat
3. Window event might trigger close
4. State reset causing unmount

**Need to check:** `/Users/nemo/Desktop/todo/sticky-todo-app/src/renderer/src/components/ToolApprovalCard.tsx`

---

## Recommended Fixes

### Priority 1: Add Conversation History (CRITICAL)
**File:** `/Users/nemo/Desktop/todo/sticky-todo-app/src/main/main.ts`

Current single-turn approach won't work for multi-step conversations. Need to:
1. Store message history in main process or pass it from renderer
2. Build messages array with full conversation context
3. Limit history to last 10-20 messages to avoid token limits

### Priority 2: Add Comprehensive Date Parsing Rules
**File:** `/Users/nemo/Desktop/todo/sticky-todo-app/src/main/main.ts`

Add the detailed date parsing section shown above to the system prompt.

### Priority 3: Add List Detection Instructions
**File:** `/Users/nemo/Desktop/todo/sticky-todo-app/src/main/main.ts`

Add explicit instructions:
```
TASK LIST DETECTION - When user provides multiple tasks:

1. **Recognize list formats:**
   - Numbered: "1. Task one 2. Task two 3. Task three"
   - Numbered with newlines: "1. Task one\n2. Task two\n3. Task three"
   - Bullets: "- Task one - Task two - Task three"
   - Bullets with newlines: "- Task one\n- Task two\n- Task three"
   - Implicit: "create tasks for X, Y, and Z"

2. **Count tasks:**
   - Count the number of distinct items in the list
   - Each number/bullet/comma-separated item = 1 task

3. **Choose correct tool:**
   - If 1 task → Use create_todo
   - If 2+ tasks → Use create_multiple_todos

4. **Extract task details from EACH item:**
   - Title: The main task description
   - Due date: Look for "due tomorrow", "by 5PM", "on Nov 18", etc.
   - Priority: Look for "urgent", "ASAP", "important", etc.

EXAMPLE:
User: "create the following items for me\n1. Message Mani about PT - due tomorrow at noon\n2. Use up my claude credits due on Nov 18th\n3. apply for wealth simple CC due tomorrow at 5PM"

You should:
1. Detect: 3 tasks in numbered list format
2. Use: create_multiple_todos
3. Extract:
   Task 1: title="Message Mani about PT", due_date="2024-11-08T12:00:00"
   Task 2: title="Use up my claude credits", due_date="2024-11-18T23:59:59"
   Task 3: title="Apply for wealth simple CC", due_date="2024-11-08T17:00:00"
```

### Priority 4: Fix Chat Closing Behavior
Need to investigate why chat closes after tool approval and remove that behavior.

---

## Implementation Order

1. **IMMEDIATE:** Add conversation history support (fixes hallucination issue)
2. **IMMEDIATE:** Add comprehensive date parsing rules (fixes wrong dates/times)
3. **HIGH:** Add list detection instructions (fixes only creating 1 task)
4. **MEDIUM:** Fix chat closing behavior

---

## Model Consideration

**Current model:** `claude-3-haiku-20240307`

For complex tasks like:
- Multi-step conversation tracking
- Natural language date parsing
- List pattern recognition

Consider upgrading to:
- `claude-3-5-sonnet-20241022` (much better at following complex instructions)
- Or at minimum `claude-3-sonnet-20240229`

Haiku is fast and cheap but struggles with complex prompt instructions.
