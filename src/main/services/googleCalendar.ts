import { google, calendar_v3 } from 'googleapis';
import type { Todo } from '../database/queries.js';

export interface CalendarEvent {
  id?: string;
  summary: string;
  description?: string;
  start: {
    dateTime?: string;
    date?: string;
    timeZone?: string;
  };
  end: {
    dateTime?: string;
    date?: string;
    timeZone?: string;
  };
  status?: string;
  updated?: string;
}

export class GoogleCalendarClient {
  private calendar: calendar_v3.Calendar;

  constructor(private auth: any) {
    this.calendar = google.calendar({ version: 'v3', auth });
  }

  /**
   * Create a calendar event from a todo
   */
  async createEvent(calendarId: string, todo: Todo): Promise<CalendarEvent> {
    const event = this.mapTodoToEvent(todo);

    const response = await this.calendar.events.insert({
      calendarId,
      requestBody: event,
    });

    if (!response.data.id) {
      throw new Error('Failed to create calendar event - no ID returned');
    }

    return response.data as CalendarEvent;
  }

  /**
   * Update an existing calendar event
   */
  async updateEvent(calendarId: string, eventId: string, todo: Todo): Promise<CalendarEvent> {
    const event = this.mapTodoToEvent(todo);

    const response = await this.calendar.events.update({
      calendarId,
      eventId,
      requestBody: event,
    });

    return response.data as CalendarEvent;
  }

  /**
   * Delete a calendar event
   */
  async deleteEvent(calendarId: string, eventId: string): Promise<void> {
    await this.calendar.events.delete({
      calendarId,
      eventId,
    });
  }

  /**
   * Get a single calendar event
   */
  async getEvent(calendarId: string, eventId: string): Promise<CalendarEvent | null> {
    try {
      const response = await this.calendar.events.get({
        calendarId,
        eventId,
      });

      return response.data as CalendarEvent;
    } catch (error: any) {
      if (error.code === 404) {
        return null;
      }
      throw error;
    }
  }

  /**
   * List events modified since a specific time
   */
  async listEventsSince(calendarId: string, since: Date): Promise<CalendarEvent[]> {
    const response = await this.calendar.events.list({
      calendarId,
      updatedMin: since.toISOString(),
      singleEvents: true,
      orderBy: 'updated',
      maxResults: 2500,
    });

    return (response.data.items || []) as CalendarEvent[];
  }

  /**
   * List all calendars for the user
   */
  async listCalendars(): Promise<Array<{ id: string; summary: string; primary?: boolean }>> {
    const response = await this.calendar.calendarList.list();

    return (response.data.items || []).map((cal) => ({
      id: cal.id || '',
      summary: cal.summary || 'Unnamed Calendar',
      primary: cal.primary || false,
    }));
  }

  /**
   * Get the primary calendar ID
   */
  async getPrimaryCalendarId(): Promise<string> {
    const calendars = await this.listCalendars();
    const primary = calendars.find((cal) => cal.primary);
    return primary?.id || 'primary';
  }

  /**
   * Map a Todo to a Google Calendar Event
   */
  private mapTodoToEvent(todo: Todo): calendar_v3.Schema$Event {
    const dueDate = todo.due_date ? new Date(todo.due_date) : null;

    // Build event title
    let summary = todo.title;
    if (todo.priority && todo.priority >= 7) {
      summary = `⚠️ ${summary}`;
    }

    // Build description with todo details
    let description = '';
    if (todo.description) {
      description += `${todo.description}\n\n`;
    }
    if (todo.details) {
      description += `${todo.details}\n\n`;
    }
    description += `Status: ${todo.status}\n`;
    description += `Priority: ${todo.priority || 0}\n`;
    description += `\n[Created in Sticky Todo App]`;

    const event: calendar_v3.Schema$Event = {
      summary,
      description,
    };

    // Set event time
    if (dueDate) {
      // If due date has time component, use dateTime
      const hasTime = dueDate.getHours() !== 0 || dueDate.getMinutes() !== 0;

      if (hasTime) {
        event.start = {
          dateTime: dueDate.toISOString(),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        };
        event.end = {
          dateTime: new Date(dueDate.getTime() + 60 * 60 * 1000).toISOString(), // 1 hour later
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        };
      } else {
        // All-day event
        const dateStr = dueDate.toISOString().split('T')[0];
        event.start = { date: dateStr };
        event.end = { date: dateStr };
      }
    } else {
      // No due date - create all-day event for today
      const today = new Date().toISOString().split('T')[0];
      event.start = { date: today };
      event.end = { date: today };
    }

    // Set status based on todo status
    if (todo.status === 'completed') {
      event.status = 'confirmed';
      event.summary = `✓ ${event.summary}`;
    }

    return event;
  }

  /**
   * Map a Google Calendar Event to Todo fields
   */
  mapEventToTodo(event: CalendarEvent): Partial<Todo> {
    const todo: Partial<Todo> = {
      title: event.summary || 'Untitled',
      description: event.description,
    };

    // Parse due date
    if (event.start?.dateTime) {
      todo.due_date = event.start.dateTime;
    } else if (event.start?.date) {
      todo.due_date = `${event.start.date}T00:00:00.000Z`;
    }

    // Parse status
    if (event.status === 'cancelled') {
      todo.status = 'hidden';
    } else if (event.summary?.startsWith('✓')) {
      todo.status = 'completed';
      todo.title = event.summary.substring(2).trim(); // Remove checkmark
    }

    return todo;
  }
}
