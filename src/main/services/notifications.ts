import { Notification } from 'electron';
import * as queries from '../database/queries.js';
import { getLoggingService } from './loggingService.js';

export class NotificationService {
  private checkInterval: NodeJS.Timeout | null = null;
  private logger = getLoggingService();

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
        this.logger.logNotification(null, `Found ${pendingNotifications.length} pending notifications`);
      }

      for (const notification of pendingNotifications) {
        this.sendNotification(notification);
      }
    } catch (error) {
      this.logger.logError('NotificationService', error, { context: 'checkAndSendPendingNotifications' });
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
        this.logger.logNotification(notification.todo_id, 'Notification clicked');
        // Could emit an event to open the app and navigate to the todo
      });

      electronNotification.show();

      // Mark as sent in database
      queries.markNotificationAsSent(notification.id);

      this.logger.logNotification(
        notification.todo_id,
        `Sent ${timeText} notification`,
        { title: notification.todo_title }
      );
    } catch (error) {
      this.logger.logError('NotificationService', error, {
        context: 'sendNotification',
        todoId: notification.todo_id
      });
      console.error('[NotificationService] Error sending notification:', error);
    }
  }

  /**
   * Start the notification scheduler
   * Checks every minute for due notifications
   */
  public start() {
    this.logger.logNotification(null, 'Starting queue-based notification scheduler');

    // Check immediately on start
    this.checkAndSendPendingNotifications();

    // Then check every minute
    this.checkInterval = setInterval(() => {
      this.checkAndSendPendingNotifications();
    }, 60 * 1000); // Check every 60 seconds

    this.logger.logNotification(null, 'Notification scheduler started');
  }

  /**
   * Stop the notification scheduler
   */
  public stop() {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
      this.logger.logNotification(null, 'Notification scheduler stopped');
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
    this.logger.logNotification(null, 'Test notification sent', { title, body });
  }
}
