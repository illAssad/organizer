import { Notification } from 'electron';
import * as queries from '../database/queries.js';

export class NotificationService {
  private checkInterval: NodeJS.Timeout | null = null;

  constructor() {
    // No need to store getTodos callback anymore - we query directly from database
  }

  /**
   * Check for and send any pending notifications
   * A notification is pending if:
   * - scheduled_time <= now
   * - sent_at is NULL
   * - associated todo is still pending or in_progress
   */
  private checkAndSendPendingNotifications() {
    try {
      const pendingNotifications = queries.getPendingNotifications();

      if (pendingNotifications.length > 0) {
        console.log(`[NotificationService] Found ${pendingNotifications.length} pending notifications`);
      }

      for (const notification of pendingNotifications) {
        this.sendNotification(notification);
      }
    } catch (error) {
      console.error('[NotificationService] Error checking pending notifications:', error);
    }
  }

  /**
   * Send a single notification and mark it as sent
   */
  private sendNotification(notification: queries.ScheduledNotification) {
    try {
      const timeText = notification.notification_type === '24h' ? '24 hours' : '1 hour';

      const electronNotification = new Notification({
        title: `Task Due in ${timeText}`,
        body: notification.todo_title || 'Untitled Task',
        subtitle: notification.todo_description || '',
        sound: 'default',
        urgency: notification.notification_type === '1h' ? 'critical' : 'normal'
      });

      electronNotification.on('click', () => {
        console.log('[NotificationService] Notification clicked for todo:', notification.todo_id);
        // Could emit an event to open the app and navigate to the todo
      });

      electronNotification.show();

      // Mark as sent in database
      queries.markNotificationAsSent(notification.id);

      console.log(`[NotificationService] Sent ${timeText} notification for todo #${notification.todo_id}: ${notification.todo_title}`);
    } catch (error) {
      console.error('[NotificationService] Error sending notification:', error);
    }
  }

  /**
   * Start the notification scheduler
   * Checks every minute for due notifications
   */
  public start() {
    console.log('[NotificationService] Starting queue-based notification scheduler...');

    // Check immediately on start
    this.checkAndSendPendingNotifications();

    // Then check every minute
    this.checkInterval = setInterval(() => {
      this.checkAndSendPendingNotifications();
    }, 60 * 1000); // Check every 60 seconds

    console.log('[NotificationService] Notification scheduler started');
  }

  /**
   * Stop the notification scheduler
   */
  public stop() {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
      console.log('[NotificationService] Notification scheduler stopped');
    }
  }

  /**
   * Manual test notification
   */
  public testNotification(title: string, body: string) {
    const notification = new Notification({
      title: title || 'Test Notification',
      body: body || 'This is a test notification from the queue-based system',
      sound: 'default'
    });
    notification.show();
    console.log('[NotificationService] Test notification sent');
  }
}
