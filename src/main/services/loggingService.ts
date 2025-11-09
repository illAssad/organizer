import { app } from 'electron';
import { join } from 'path';
import { writeFileSync, appendFileSync, readdirSync, statSync, unlinkSync, mkdirSync, existsSync } from 'fs';

/**
 * File-based logging service with automatic rotation and cleanup
 * - Creates new log file every 10 minutes
 * - Deletes logs older than 2 weeks
 * - Thread-safe append operations
 * - Structured log format: [timestamp] [component] [todoId] message
 */
export class LoggingService {
  private logsDir: string;
  private currentLogFile: string | null = null;
  private rotationInterval: NodeJS.Timeout | null = null;
  private readonly ROTATION_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes
  private readonly MAX_LOG_AGE_MS = 14 * 24 * 60 * 60 * 1000; // 2 weeks

  constructor() {
    // Initialize logs directory in user data folder
    const userDataPath = app.getPath('userData');
    this.logsDir = join(userDataPath, 'logs');

    // Create logs directory if it doesn't exist
    if (!existsSync(this.logsDir)) {
      mkdirSync(this.logsDir, { recursive: true });
    }

    // Clean up old logs on startup
    this.cleanupOldLogs();

    // Start first log file
    this.rotateLogFile();

    // Set up automatic rotation every 10 minutes
    this.rotationInterval = setInterval(() => {
      this.rotateLogFile();
      this.cleanupOldLogs();
    }, this.ROTATION_INTERVAL_MS);

    this.log('LoggingService', null, 'INFO', 'Logging service initialized');
  }

  /**
   * Create a new log file with timestamp-based naming
   */
  private rotateLogFile(): void {
    const timestamp = this.getTimestampForFilename();
    this.currentLogFile = join(this.logsDir, `${timestamp}.txt`);

    // Create the file with header
    const header = `=== Log started at ${new Date().toISOString()} ===\n`;
    try {
      writeFileSync(this.currentLogFile, header, 'utf8');
    } catch (error) {
      console.error('[LoggingService] Failed to create log file:', error);
    }
  }

  /**
   * Delete log files older than 2 weeks
   */
  private cleanupOldLogs(): void {
    try {
      const now = Date.now();
      const files = readdirSync(this.logsDir);

      let deletedCount = 0;
      for (const file of files) {
        if (!file.endsWith('.txt')) continue;

        const filePath = join(this.logsDir, file);
        const stats = statSync(filePath);
        const age = now - stats.mtimeMs;

        if (age > this.MAX_LOG_AGE_MS) {
          try {
            unlinkSync(filePath);
            deletedCount++;
          } catch (error) {
            console.error(`[LoggingService] Failed to delete old log ${file}:`, error);
          }
        }
      }

      if (deletedCount > 0) {
        this.log('LoggingService', null, 'INFO', `Cleaned up ${deletedCount} old log files`);
      }
    } catch (error) {
      console.error('[LoggingService] Failed to cleanup old logs:', error);
    }
  }

  /**
   * Get timestamp string for filename: YYYY-MM-DD_HH-mm-ss
   */
  private getTimestampForFilename(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    return `${year}-${month}-${day}_${hours}-${minutes}-${seconds}`;
  }

  /**
   * Get timestamp string for log entries: YYYY-MM-DD HH:mm:ss.SSS
   */
  private getTimestampForLog(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    const ms = String(now.getMilliseconds()).padStart(3, '0');
    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}.${ms}`;
  }

  /**
   * Core logging method
   * Format: [timestamp] [component] [todoId] [level] message
   */
  private log(component: string, todoId: number | null, level: 'INFO' | 'WARN' | 'ERROR', message: string): void {
    if (!this.currentLogFile) return;

    const timestamp = this.getTimestampForLog();
    const todoTag = todoId !== null ? `[Todo#${todoId}]` : '[System]';
    const logLine = `[${timestamp}] [${component}] ${todoTag} [${level}] ${message}\n`;

    try {
      appendFileSync(this.currentLogFile, logLine, 'utf8');
    } catch (error) {
      console.error('[LoggingService] Failed to write to log:', error);
    }
  }

  /**
   * Log notification-related events
   */
  logNotification(todoId: number | null, action: string, details?: any): void {
    const message = details
      ? `${action} - ${JSON.stringify(details)}`
      : action;
    this.log('Notification', todoId, 'INFO', message);
  }

  /**
   * Log sync-related events
   */
  logSync(todoId: number | null, action: string, details?: any): void {
    const message = details
      ? `${action} - ${JSON.stringify(details)}`
      : action;
    this.log('Sync', todoId, 'INFO', message);
  }

  /**
   * Log todo update events
   */
  logTodoUpdate(todoId: number, fields: string[], details?: any): void {
    const fieldsStr = fields.join(', ');
    const message = details
      ? `Updated fields: ${fieldsStr} - ${JSON.stringify(details)}`
      : `Updated fields: ${fieldsStr}`;
    this.log('TodoUpdate', todoId, 'INFO', message);
  }

  /**
   * Log errors
   */
  logError(component: string, error: any, context?: any): void {
    const errorMsg = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : '';
    const contextStr = context ? ` - Context: ${JSON.stringify(context)}` : '';
    const message = `${errorMsg}${contextStr}\nStack: ${stack}`;
    this.log(component, null, 'ERROR', message);
  }

  /**
   * Log warning
   */
  logWarning(component: string, todoId: number | null, message: string, details?: any): void {
    const fullMessage = details
      ? `${message} - ${JSON.stringify(details)}`
      : message;
    this.log(component, todoId, 'WARN', fullMessage);
  }

  /**
   * Log database operations
   */
  logDatabase(action: string, details?: any): void {
    const message = details
      ? `${action} - ${JSON.stringify(details)}`
      : action;
    this.log('Database', null, 'INFO', message);
  }

  /**
   * Shutdown logging service
   */
  shutdown(): void {
    if (this.rotationInterval) {
      clearInterval(this.rotationInterval);
      this.rotationInterval = null;
    }
    this.log('LoggingService', null, 'INFO', 'Logging service shutdown');
  }

  /**
   * Get current log file path (for debugging)
   */
  getCurrentLogFile(): string | null {
    return this.currentLogFile;
  }

  /**
   * Get logs directory path
   */
  getLogsDirectory(): string {
    return this.logsDir;
  }
}

// Singleton instance
let loggingService: LoggingService | null = null;

export function initLoggingService(): LoggingService {
  if (!loggingService) {
    loggingService = new LoggingService();
  }
  return loggingService;
}

export function getLoggingService(): LoggingService {
  if (!loggingService) {
    throw new Error('Logging service not initialized. Call initLoggingService() first.');
  }
  return loggingService;
}

export function shutdownLoggingService(): void {
  if (loggingService) {
    loggingService.shutdown();
    loggingService = null;
  }
}
