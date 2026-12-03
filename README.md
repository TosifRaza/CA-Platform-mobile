# CA-Platform-mobile (CA ProFlow Mobile)

React Native (Expo SDK 58 + TypeScript) mobile app connected to `CA-Platform-backend` (`/api/v1`), providing **Job View** and **Documents** (Upload + Import from WhatsApp).

## Features

1. **Job View**
   - Search by client, PAN, job code, work name, or employee.
   - Independent filters for Job Type, Client, Employee, and Status + Clear.
   - Mobile Card View and optional horizontal Spreadsheet Grid toggle.
   - Export filtered jobs to CSV via native share sheet.
   - Unified 5-tab Job Detail sheet (`Dates`, `Documents`, `Team & Transfers`, `Daily Logs`, `Submissions`) with Reopen Task, Complete/Partial Transfer, and CA Final Approval / Send Back for Revision.
2. **Documents**
   - **Client Vault** & **Document Types** (for Admins).
   - Client folder selector with Vault Readiness progress bar, search, type filter, and workflow stage pills (`All`, `Available`, `Pending`, `Ready to Email`, `Requested`).
   - **Upload Documents**: multi-select document types, quick-add new type, attach via Files, Photo Gallery, or Camera scan, or track as Not Available.
   - **Import from WhatsApp (WP)**:
     - **Direct Share from WhatsApp**: Native Android `ACTION_SEND` / `ACTION_SEND_MULTIPLE` Share Target (`expo-share-intent`) opens CA ProFlow with shared WhatsApp files pre-queued.
     - **In-App WhatsApp Picker**: Browse WhatsApp Documents/Media folder (Android SAF), pick WhatsApp PDFs/Docs, or open WhatsApp Images album, with automatic duplicate matching to update existing Missing/Pending records.

## Run Locally

Make sure `CA-Platform-backend` is running on port `5001`.

```powershell
npm install
npx expo start
```

- **Expo Go on Android/iOS phone (Wi-Fi)**: Scan the QR code. The app auto-detects your host machine LAN IP for `:5001/api/v1` (or configure it in **Backend Server Settings** on the Sign In screen).
- **Native Android build (required for direct "Share from WhatsApp → CA ProFlow")**:
  ```powershell
  npx expo prebuild --platform android
  npx expo run:android
  ```
