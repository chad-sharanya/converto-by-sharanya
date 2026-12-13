# Converto — By Sharanya

A simplistic, mobile-first web app that automatically detects file formats and converts files right on your device. Built as an installable Progressive Web App (PWA) and structured to port cleanly into native **iOS** and **Android** apps using Capacitor.

## Run Locally (Web App)

From this folder in PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File .\serve.ps1
```

Then open `http://127.0.0.1:4180/` in your browser (or on your phone over local Wi-Fi, or toggle Mobile Device Toolbar in DevTools).

## Supported Conversions

- **Images (`JPG`, `PNG`, `WEBP`, `GIF`, `BMP`, `ICO`, `SVG`, `AVIF`)** → `PDF`, `PNG`, `JPG`, `WEBP`, `BMP`, `ICO`
- **PDF (`PDF`)** → `PNG`, `JPG`, `WEBP`, `TXT` *(multi-page image exports bundle cleanly into a `.zip`)*
- **Text & Markup (`TXT`, `MD`, `HTML`, `XML`)** → `PDF`, `HTML`, `MD`, `TXT`, `PNG`
- **Data (`CSV`, `JSON`)** → `JSON`, `CSV`, `HTML`, `TXT`, `PDF`

## Porting to iOS & Android Later (Capacitor)

When you're ready to package **Converto** for the App Store and Google Play (with Node.js installed):

1. Install Capacitor:
   ```bash
   npm install @capacitor/core @capacitor/cli
   ```
2. Build the `www/` bundle and add platforms:
   ```bash
   npm run prepare:www
   npx cap add android
   npx cap add ios
   ```
3. Sync web changes and open in Android Studio / Xcode:
   ```bash
   npm run cap:sync
   npx cap open android
   npx cap open ios
   ```
