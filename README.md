# Kenya Business Management System

A modular, responsive business management system starter for a Kenya-based company. It focuses on compliance, reminders, reporting, training, office administration, ICT assets, and subscriptions with a clean role-based dashboard experience.

## What is included

- Centralized dashboard with active reminders, upcoming deadlines, cost snapshots, and AI-style compliance insights
- Core compliance module covering:
  - CR12 tracking
  - income tax due April 30
  - TCC renewal
  - Sheria House returns in March
  - CPD tracking
  - company profile updates
  - September tax compliance review
  - monthly NSSF, SHA, PAYE by the 9th
  - VAT by the 20th
  - business permit and workplace registration by February 10
  - tenancy review every 3 years
- NCA and ICT certification tracking with expiry dates, checklist tags, and document upload metadata
- Training and CPD tracking with the April to June requirement and KES 5,000 budget monitoring
- Office administration for recurring supplies, maintenance planning, vendors, and expenses
- ICT asset register and software subscription tracking
- Role-based navigation for `Admin`, `Accountant`, `HR`, and `Operations Manager`
- Export features for full backup JSON, compliance CSV, expense CSV, and calendar ICS

## Tech approach

This implementation now supports a normal Vite workflow for development, while still keeping the original lightweight browser-native structure:

- Vite dev server and production build
- Plain HTML, CSS, and browser-native ES modules
- Local persistence with `localStorage`
- Lightweight Node static server as a fallback option

That keeps the app easy to run in VS Code today and easy to extend into a fuller production stack later.

## Run in VS Code

1. Open this folder in VS Code.
2. Open the terminal in that folder.
3. Dependencies are already installed in this folder, so you can start immediately:

```powershell
& "C:\Program Files\nodejs\npm.cmd" run dev
```

4. Open:

- [http://127.0.0.1:4173](http://127.0.0.1:4173)

If `npm` is already available in your terminal, the short version works too:

```powershell
npm run dev
```

If you ever need to reinstall packages later on this Windows machine, use the helper script:

```powershell
.\setup.ps1
```

VS Code task shortcuts are included in [.vscode/tasks.json](/C:/Users/USER/Documents/Codex/2026-04-21-i-started-building-this-conyinue-from/.vscode/tasks.json), so you can also use `Terminal` -> `Run Task` -> `Install Dependencies` or `Vite Dev Server`.

## Build for production

```powershell
& "C:\Program Files\nodejs\npm.cmd" run build
```

Vite writes the production-ready files into `dist/`.

## Fallback server

If you want the original dependency-light preview server, [server.js](/C:/Users/USER/Documents/Codex/2026-04-21-i-started-building-this-conyinue-from/server.js) still works:

```powershell
& "C:\Users\USER\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" server.js
```

## Demo login accounts

- `admin@apexke.co.ke` / `Admin123!`
- `finance@apexke.co.ke` / `Finance123!`
- `hr@apexke.co.ke` / `Hr12345!`
- `ops@apexke.co.ke` / `Ops12345!`

## Project structure

- [index.html](/C:/Users/USER/Documents/Codex/2026-04-21-i-started-building-this-conyinue-from/index.html)
- [styles/app.css](/C:/Users/USER/Documents/Codex/2026-04-21-i-started-building-this-conyinue-from/styles/app.css)
- [src/app.mjs](/C:/Users/USER/Documents/Codex/2026-04-21-i-started-building-this-conyinue-from/src/app.mjs)
- [src/data/seed.mjs](/C:/Users/USER/Documents/Codex/2026-04-21-i-started-building-this-conyinue-from/src/data/seed.mjs)
- [src/lib/date.mjs](/C:/Users/USER/Documents/Codex/2026-04-21-i-started-building-this-conyinue-from/src/lib/date.mjs)
- [src/lib/export.mjs](/C:/Users/USER/Documents/Codex/2026-04-21-i-started-building-this-conyinue-from/src/lib/export.mjs)
- [src/lib/storage.mjs](/C:/Users/USER/Documents/Codex/2026-04-21-i-started-building-this-conyinue-from/src/lib/storage.mjs)
- [setup.ps1](/C:/Users/USER/Documents/Codex/2026-04-21-i-started-building-this-conyinue-from/setup.ps1)
- [vite.config.mjs](/C:/Users/USER/Documents/Codex/2026-04-21-i-started-building-this-conyinue-from/vite.config.mjs)
- [.vscode/tasks.json](/C:/Users/USER/Documents/Codex/2026-04-21-i-started-building-this-conyinue-from/.vscode/tasks.json)
- [server.js](/C:/Users/USER/Documents/Codex/2026-04-21-i-started-building-this-conyinue-from/server.js)

## Current limitations

- Authentication is demo-only because there is no backend identity provider in this workspace
- Document uploads currently store file metadata in the browser, not the actual binary files
- Notifications are in-app reminders rather than scheduled email delivery
- The app uses browser storage instead of a real cloud database

## Best next upgrades

1. Replace `localStorage` with Supabase, Firebase, or PostgreSQL plus an API layer.
2. Swap demo auth for a real identity provider and hashed user management.
3. Add background jobs for email reminders and overdue escalation.
4. Add QuickBooks API sync for expenses and Google Calendar OAuth sync for due dates.
5. Add a mobile API layer and offline sync for a field-ready app extension.
