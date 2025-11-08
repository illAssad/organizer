import { google } from 'googleapis';
import { safeStorage } from 'electron';
import type { DatabaseSync } from 'node:sqlite';

export interface GoogleAuthTokens {
  access_token: string;
  refresh_token?: string;
  expiry_date?: number;
}

export interface GoogleAuthStatus {
  isAuthenticated: boolean;
  email?: string;
  expiresAt?: number;
}

export class GoogleAuthService {
  private oauth2Client: any;
  private readonly SCOPES = [
    'https://www.googleapis.com/auth/calendar',
    'https://www.googleapis.com/auth/tasks',
  ];

  // Google OAuth2 client credentials for desktop app
  // Google OAuth2 client credentials from environment variables
  private readonly CLIENT_ID = 'process.env.GOOGLE_CLIENT_ID || ''';
  private readonly CLIENT_SECRET = 'process.env.GOOGLE_CLIENT_SECRET || ''';
  private readonly REDIRECT_URI = 'http://localhost:3000/callback'; // BrowserWindow redirect flow

  constructor(private db: DatabaseSync) {
    this.oauth2Client = new google.auth.OAuth2(
      this.CLIENT_ID,
      this.CLIENT_SECRET,
      this.REDIRECT_URI
    );
  }

  /**
   * Generate OAuth2 authorization URL for BrowserWindow flow
   */
  public getAuthorizationUrl(): string {
    return this.oauth2Client.generateAuthUrl({
      access_type: 'offline', // Request refresh token
      scope: this.SCOPES,
      prompt: 'consent', // Force consent screen to ensure refresh token
    });
  }

  /**
   * Extract authorization code from redirect URL
   */
  public extractCodeFromUrl(url: string): string | null {
    try {
      const urlObj = new URL(url);
      return urlObj.searchParams.get('code');
    } catch {
      return null;
    }
  }

  /**
   * Exchange authorization code for tokens
   */
  public async completeAuthorization(code: string): Promise<GoogleAuthTokens> {
    try {
      const { tokens } = await this.oauth2Client.getToken(code);

      if (!tokens.access_token) {
        throw new Error('No access token received from Google');
      }

      // Save tokens securely
      await this.saveTokens(tokens);

      return tokens;
    } catch (error: any) {
      console.error('Error completing Google authorization:', error);
      throw new Error(`Failed to complete authorization: ${error.message}`);
    }
  }

  /**
   * Save tokens to encrypted storage
   */
  private async saveTokens(tokens: GoogleAuthTokens): Promise<void> {
    // Encrypt refresh token (most sensitive)
    if (tokens.refresh_token) {
      const encryptedRefreshToken = safeStorage.encryptString(tokens.refresh_token);
      const refreshTokenBase64 = encryptedRefreshToken.toString('base64');

      const stmt = this.db.prepare(`
        INSERT OR REPLACE INTO settings (key, value, updated_at)
        VALUES (?, ?, datetime('now'))
      `);

      stmt.run('google_oauth_refresh_token', refreshTokenBase64);
    }

    // Store access token and expiry (less sensitive, short-lived)
    if (tokens.access_token) {
      const stmt = this.db.prepare(`
        INSERT OR REPLACE INTO settings (key, value, updated_at)
        VALUES (?, ?, datetime('now'))
      `);

      stmt.run('google_oauth_access_token', tokens.access_token);
    }

    if (tokens.expiry_date) {
      const stmt = this.db.prepare(`
        INSERT OR REPLACE INTO settings (key, value, updated_at)
        VALUES (?, ?, datetime('now'))
      `);

      stmt.run('google_oauth_expiry', tokens.expiry_date.toString());
    }
  }

  /**
   * Load tokens from storage
   */
  private async loadTokens(): Promise<GoogleAuthTokens | null> {
    try {
      const stmt = this.db.prepare(`
        SELECT key, value FROM settings
        WHERE key IN ('google_oauth_refresh_token', 'google_oauth_access_token', 'google_oauth_expiry')
      `);

      const rows = stmt.all() as { key: string; value: string }[];

      if (rows.length === 0) {
        return null;
      }

      const tokens: GoogleAuthTokens = {} as GoogleAuthTokens;

      for (const row of rows) {
        if (row.key === 'google_oauth_refresh_token') {
          const encryptedBuffer = Buffer.from(row.value, 'base64');
          tokens.refresh_token = safeStorage.decryptString(encryptedBuffer);
        } else if (row.key === 'google_oauth_access_token') {
          tokens.access_token = row.value;
        } else if (row.key === 'google_oauth_expiry') {
          tokens.expiry_date = parseInt(row.value, 10);
        }
      }

      return tokens;
    } catch (error) {
      console.error('Error loading Google tokens:', error);
      return null;
    }
  }

  /**
   * Get authenticated OAuth2 client
   */
  public async getAuthenticatedClient(): Promise<any> {
    const tokens = await this.loadTokens();

    if (!tokens) {
      throw new Error('Not authenticated with Google');
    }

    // Set credentials
    this.oauth2Client.setCredentials(tokens);

    // Check if token needs refresh
    if (tokens.expiry_date && tokens.expiry_date < Date.now()) {
      try {
        const { credentials } = await this.oauth2Client.refreshAccessToken();
        await this.saveTokens(credentials);
        this.oauth2Client.setCredentials(credentials);
      } catch (error) {
        console.error('Error refreshing token:', error);
        throw new Error('Failed to refresh access token. Please re-authenticate.');
      }
    }

    return this.oauth2Client;
  }

  /**
   * Check authentication status
   */
  public async getAuthStatus(): Promise<GoogleAuthStatus> {
    const tokens = await this.loadTokens();

    if (!tokens || !tokens.access_token) {
      return { isAuthenticated: false };
    }

    // We have tokens, so we're authenticated
    const status: GoogleAuthStatus = {
      isAuthenticated: true,
      expiresAt: tokens.expiry_date,
    };

    // Try to get user email, but don't fail if it doesn't work
    try {
      const auth = await this.getAuthenticatedClient();
      const oauth2 = google.oauth2({ version: 'v2', auth });
      const userInfo = await oauth2.userinfo.get();
      status.email = userInfo.data.email || undefined;
    } catch (error) {
      // Email fetch failed, but we still have valid tokens
      console.log('[Google] Could not fetch user email, but tokens exist');
    }

    return status;
  }

  /**
   * Revoke access and delete stored tokens
   */
  public async disconnect(): Promise<void> {
    try {
      const tokens = await this.loadTokens();

      if (tokens && tokens.access_token) {
        // Revoke the token with Google
        await this.oauth2Client.revokeToken(tokens.access_token);
      }
    } catch (error) {
      console.error('Error revoking token:', error);
      // Continue to delete local tokens even if revocation fails
    }

    // Delete all Google-related settings
    const stmt = this.db.prepare(`
      DELETE FROM settings
      WHERE key LIKE 'google_%'
    `);

    stmt.run();
  }

  /**
   * Check if user is authenticated
   */
  public async isAuthenticated(): Promise<boolean> {
    const status = await this.getAuthStatus();
    return status.isAuthenticated;
  }
}
