# Distribution Guide for Sticky Todo App

## Table of Contents
1. [Desktop App Distribution (Electron)](#desktop-app-distribution)
2. [Mobile App Conversion](#mobile-app-conversion)

---

## Desktop App Distribution (Electron)

### Prerequisites
Before building for production, you need:

1. **Icons** (create a `build/` directory with icons):
   - **macOS**: `build/icon.icns` (1024x1024px)
   - **Windows**: `build/icon.ico` (256x256px)
   - **Linux**: `build/icons/` folder with PNG files (512x512, 256x256, 128x128, 64x64, 32x32, 16x16)

   You can use online tools like:
   - https://www.iconfinder.com (find/purchase icons)
   - https://cloudconvert.com (convert PNG → ICNS/ICO)

2. **Mac entitlements** (for macOS builds):
   Create `build/entitlements.mac.plist`:
   ```xml
   <?xml version="1.0" encoding="UTF-8"?>
   <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
   <plist version="1.0">
   <dict>
     <key>com.apple.security.cs.allow-jit</key>
     <true/>
     <key>com.apple.security.cs.allow-unsigned-executable-memory</key>
     <true/>
     <key>com.apple.security.cs.allow-dyld-environment-variables</key>
     <true/>
   </dict>
   </plist>
   ```

### Building for Production

#### 1. Build for your current platform:
```bash
npm run build
```

This will create installers in the `release/` folder:
- **macOS**: `.dmg` and `.zip` files
- **Windows**: `.exe` installer and portable `.exe`
- **Linux**: `.AppImage`, `.deb`, `.rpm`

#### 2. Build for specific platforms:
```bash
# Build for macOS only
npm run build -- --mac

# Build for Windows only (requires Windows or Wine)
npm run build -- --win

# Build for Linux only
npm run build -- --linux

# Build for all platforms
npm run build -- --mac --win --linux
```

#### 3. Build unsigned (faster, for testing):
```bash
npm run build -- --mac --config.mac.identity=null
```

### Code Signing & Notarization

#### For macOS (Required for distribution):
1. **Get an Apple Developer Account** ($99/year)
2. **Create certificates** in Xcode or Apple Developer portal
3. **Add to your environment**:
   ```bash
   export APPLE_ID="your@email.com"
   export APPLE_APP_SPECIFIC_PASSWORD="xxxx-xxxx-xxxx-xxxx"
   export APPLE_TEAM_ID="XXXXXXXXXX"
   ```
4. **Update electron-builder.json**:
   ```json
   {
     "mac": {
       "identity": "Developer ID Application: Your Name (TEAMID)",
       "notarize": {
         "teamId": "XXXXXXXXXX"
       }
     }
   }
   ```

#### For Windows (Optional but recommended):
1. **Get a code signing certificate** (e.g., from DigiCert, Sectigo)
2. **Add to electron-builder.json**:
   ```json
   {
     "win": {
       "certificateFile": "path/to/certificate.pfx",
       "certificatePassword": "your-password"
     }
   }
   ```

### Distribution Channels

#### 1. **GitHub Releases** (Recommended for free distribution)

Setup:
```json
// In electron-builder.json, update:
{
  "publish": {
    "provider": "github",
    "owner": "your-github-username",
    "repo": "sticky-todo-app",
    "releaseType": "release"
  }
}
```

Steps:
1. Push code to GitHub
2. Create a GitHub Personal Access Token with `repo` scope
3. Set environment variable:
   ```bash
   export GH_TOKEN="your-github-token"
   ```
4. Build and publish:
   ```bash
   npm run build -- --publish always
   ```

#### 2. **Direct Distribution**
- Upload the installers from `release/` to your website
- Users download and install manually
- No auto-updates unless you set up your own update server

#### 3. **App Stores**

**Mac App Store:**
- Requires significant changes (sandboxing, different entitlements)
- Use `mas` target instead of `dmg`
- More restrictive but discoverable

**Microsoft Store:**
- Can submit Windows builds
- Requires Microsoft Developer account
- Good for corporate/enterprise users

#### 4. **Snap Store (Linux)**
- Create snapcraft.yaml
- Good for Ubuntu/Linux users
- Auto-updates built-in

### Auto-Updates

Add electron-updater to your app:
```bash
npm install electron-updater
```

In your main process (src/main/main.ts):
```typescript
import { autoUpdater } from 'electron-updater';

// Check for updates on startup
app.whenReady().then(() => {
  autoUpdater.checkForUpdatesAndNotify();
});
```

### CI/CD (Automated Builds)

#### GitHub Actions Example:
Create `.github/workflows/build.yml`:
```yaml
name: Build/release

on:
  push:
    tags:
      - 'v*'

jobs:
  release:
    runs-on: ${{ matrix.os }}

    strategy:
      matrix:
        os: [macos-latest, ubuntu-latest, windows-latest]

    steps:
      - name: Check out Git repository
        uses: actions/checkout@v3

      - name: Install Node.js
        uses: actions/setup-node@v3
        with:
          node-version: 20

      - name: Install dependencies
        run: npm install

      - name: Build/release Electron app
        uses: samuelmeuli/action-electron-builder@v1
        with:
          github_token: ${{ secrets.github_token }}
          release: ${{ startsWith(github.ref, 'refs/tags/v') }}
          mac_certs: ${{ secrets.mac_certs }}
          mac_certs_password: ${{ secrets.mac_certs_password }}
```

Then create releases by pushing tags:
```bash
git tag v1.0.0
git push origin v1.0.0
```

### Testing Your Build

Before distributing:
1. ✅ Test the installer on a clean machine
2. ✅ Check app launches correctly
3. ✅ Verify database migrations work
4. ✅ Test auto-launch (if enabled)
5. ✅ Check for console errors
6. ✅ Test on different OS versions

---

## Mobile App Conversion

### ⚠️ Important Considerations

Your app currently uses:
- **Electron APIs** (Node.js, better-sqlite3, Fastify server)
- **File system access** for database storage
- **Desktop-specific features** (auto-launch, system tray potentially)

**Converting to mobile requires significant architectural changes.**

### Option 1: Capacitor (Recommended - Easier Path)

**Capacitor** wraps your React web app into native iOS/Android apps.

#### Pros:
- ✅ Reuse most of your React/TypeScript code
- ✅ Native app with web views
- ✅ Access to native APIs (camera, GPS, notifications, etc.)
- ✅ Can publish to App Store / Play Store

#### Cons:
- ❌ Need to replace backend (no Node.js/Fastify in mobile)
- ❌ Need to replace better-sqlite3 with Capacitor SQLite plugin
- ❌ No Claude AI calls from client (security - API keys exposed)
- ❌ Performance not as good as React Native

#### Setup Steps:
```bash
# 1. Install Capacitor
npm install @capacitor/core @capacitor/cli
npm install @capacitor/ios @capacitor/android

# 2. Initialize Capacitor
npx cap init

# 3. Install SQLite plugin
npm install @capacitor-community/sqlite

# 4. Build web assets
npm run build

# 5. Add platforms
npx cap add ios
npx cap add android

# 6. Open in native IDEs
npx cap open ios
npx cap open android
```

#### Architecture Changes Needed:
```
Old (Electron):
┌──────────────┐
│  React UI    │
│      ↓       │
│  Electron    │ ← Fastify API server
│      ↓       │
│ better-sqlite3│
└──────────────┘

New (Capacitor):
┌──────────────┐
│  React UI    │
│      ↓       │
│  Capacitor   │ ← Capacitor SQLite plugin
│      ↓       │
│ Native SQLite│
└──────────────┘
     ↓
  Backend API (separate server for Claude AI)
```

### Option 2: React Native (Complete Rewrite - Better Performance)

#### Pros:
- ✅ Best mobile performance
- ✅ True native components
- ✅ Better UX/UI for mobile
- ✅ Can share business logic

#### Cons:
- ❌ Complete UI rewrite (no Ant Design)
- ❌ Must use React Native components
- ❌ Longer development time
- ❌ Different navigation system

#### Rough Time Estimate:
- **Capacitor**: 2-4 weeks (if you're familiar with mobile dev)
- **React Native**: 2-3 months (complete rewrite)

### What You Need to Change

#### 1. Database Layer
Replace better-sqlite3 with:
- **Capacitor**: `@capacitor-community/sqlite`
- **React Native**: `react-native-sqlite-storage` or `WatermelonDB`

#### 2. Backend API
Your Claude AI integration MUST move to a backend server:
```typescript
// DON'T expose API keys in mobile apps
// Instead, create a backend:

// Backend (Node.js/Express/Fastify)
app.post('/api/chat', async (req, res) => {
  const response = await anthropic.messages.create({
    // ... use API key from environment
  });
  res.json(response);
});

// Mobile app calls your backend:
fetch('https://yourdomain.com/api/chat', {
  method: 'POST',
  headers: { 'Authorization': `Bearer ${userToken}` },
  body: JSON.stringify({ message })
});
```

#### 3. File Storage
- Use Capacitor Filesystem API or React Native's AsyncStorage
- Implement cloud sync (Firebase, AWS, Supabase) for cross-device

#### 4. Authentication
You'll likely want user accounts for mobile:
- Firebase Auth
- Auth0
- Supabase Auth

### Mobile-Specific Features to Add

Once on mobile, you can add:
- 🔔 **Push notifications** for due date reminders
- 📍 **Location-based** reminders
- 📷 **Camera integration** for attaching photos
- 🔄 **Cloud sync** across devices
- 🌙 **Home screen widgets** (iOS/Android)
- ⌚ **Apple Watch / Wear OS** support

### Distribution on Mobile

#### iOS (Apple App Store):
1. **Requirements**:
   - Mac computer with Xcode
   - Apple Developer Account ($99/year)
   - App Store Connect setup

2. **Steps**:
   ```bash
   # Build for iOS
   npx cap open ios
   # In Xcode: Product → Archive → Distribute
   ```

3. **Review Process**:
   - Apple reviews your app (1-3 days typically)
   - Must follow App Store guidelines
   - May reject if bugs/issues found

#### Android (Google Play Store):
1. **Requirements**:
   - Google Play Developer Account ($25 one-time)
   - Android Studio

2. **Steps**:
   ```bash
   # Build for Android
   npx cap open android
   # In Android Studio: Build → Generate Signed Bundle
   ```

3. **Review Process**:
   - Usually approved within hours
   - Less strict than Apple
   - Can push updates faster

### Recommendation for Your Project

**For Mobile, I recommend:**

1. **Start with Desktop only** (Electron)
   - Your current app is well-suited for desktop
   - Todo/productivity apps work great on desktop
   - Less complexity, faster to market

2. **If you need mobile**, consider:
   - **Progressive Web App (PWA)** first
     - Make your web UI mobile-responsive
     - Add PWA manifest
     - Works on mobile browsers
     - Can "install" to home screen
     - NO app store needed
     - Example: `npm install vite-plugin-pwa`

3. **Then Capacitor** if you want native features
   - Easier migration path
   - Can reuse React components
   - App store distribution

4. **React Native** only if:
   - You need maximum performance
   - You want best mobile UX
   - You have time for full rewrite

### Quick Start: Make it a PWA (Simplest Mobile Solution)

Add to your Vite config:
```typescript
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Sticky Todo',
        short_name: 'Sticky Todo',
        description: 'Your productivity companion',
        theme_color: '#667eea',
        icons: [
          {
            src: 'icon-192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png'
          }
        ]
      }
    })
  ]
});
```

Then users can install it from their mobile browser without the app store!

---

## Summary

### For Desktop Distribution:
✅ **Quick Start**: `npm run build` → Share files from `release/` folder
✅ **Recommended**: Set up GitHub Releases for auto-updates
✅ **Professional**: Code sign and notarize for macOS/Windows

### For Mobile:
🎯 **Best**: Make it a PWA (works on mobile browsers, no app store)
🎯 **Good**: Use Capacitor (native app, easier conversion)
🎯 **Advanced**: React Native (best performance, full rewrite)

Need help with any specific step? Let me know!
