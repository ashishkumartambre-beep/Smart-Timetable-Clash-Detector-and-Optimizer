# Smart Timetable Clash Detector and Optimizer

A full-stack academic scheduling web application built for the **AI-Assisted Software Development Skill Lab** (Problem Statement #2) at **BMS Institute of Technology and Management (BMSITM)**. The system automatically detects faculty, classroom/lab, and student-batch timetable conflicts and computes conflict-free alternative schedules.

---

## Project Details

* **Student Name:** Ashish Kumar Tambre
* **USN:** 1BY25CS059
* **Program & Section:** B.E. Computer Science and Engineering — 3rd Semester, 'J' Section
* **Institution:** BMS Institute of Technology and Management (BMSITM), Bengaluru
* **Course:** AI-Assisted Software Development Skill Lab
* **Problem Statement #2:** Smart Timetable Clash Detector and Optimizer

---

## Problem Statement & Objective

Manual timetable preparation across multiple student sections, faculty members, and shared laboratories frequently results in overlapping assignments. This application solves that problem by:
1. Continuously scanning schedule entries for overlapping time intervals on the same day.
2. Categorizing every conflict into **Faculty**, **Classroom/Lab**, or **Student Batch** clashes.
3. Running an automated schedule optimizer to recommend conflict-free alternative slots where all three constraints (faculty, room, and batch) are simultaneously available.

---

## Key Features

### 1. Automated Three-Way Clash Detection Engine
Scans all scheduled lectures and lab sessions to flag overlapping intervals (`startA < endB && startB < endA`) with color-coded visual alerts:
* **Faculty Clash:** The same instructor is assigned to two different classes at overlapping times.
* **Classroom / Lab Clash:** The same lecture hall or laboratory is double-booked simultaneously.
* **Student Batch Clash:** The same section/batch is scheduled for two subjects at the same time.

### 2. Smart Schedule Optimizer (One-Click Resolution)
* Every detected conflict provides an **Auto-Optimize / Resolve** option.
* The optimization engine evaluates available slots across Monday–Friday (9:00 AM – 4:00 PM) and identifies slots where the **Faculty Member**, **Classroom/Lab**, and **Student Batch** are all free at the same time.
* Ranks the top 2–3 conflict-free alternatives (prioritizing same-day adjustments) and allows **one-click application** to update the timetable immediately.

### 3. Interactive Filterable Weekly Timetable Grid
* Displays a structured weekly matrix view of classes across time slots.
* Supports filtering by **Student Section**, **Faculty Member**, or **Classroom/Lab** to inspect individual schedules cleanly.
* Highlights clashing slots in red so conflicts stand out visually.

### 4. Faculty Workload & Room Utilization Analytics
* Tracks total weekly teaching hours per faculty member and flags potential overload (> 16 hours/week).
* Calculates classroom and laboratory occupancy percentages to help balance infrastructure usage.

### 5. CSV Bulk Import, Export & Pre-Loaded Demo Dataset
* Ships with realistic pre-loaded college timetable data (including intentional sample clashes) for instant demonstration and testing.
* Supports bulk uploading schedules via CSV, downloading a sample CSV template, and exporting finalized clash-free schedules as CSV or print-ready PDF views.

### 6. Accounts, Roles, Auto-Save & AI Assistant
* **Role-based access:** Coordinator (full edit rights), Faculty and Student accounts (read-only views). Passwords are hashed with scrypt; there is a token-based password-reset flow.
* **Auto-save & audit trail:** The timetable is saved to the backend every 5 minutes (or on demand) and every change is recorded in an activity log.
* **AI Timetable Assistant (optional):** A chat widget powered by Google Gemini that answers questions about the live timetable and its clashes. It needs a free `GEMINI_API_KEY` (see below); everything else works without one.

---

## Tech Stack & Architecture

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Frontend** | React 19 + Vite + Tailwind CSS 4 (TypeScript) | Responsive UI, interactive weekly grid, filters, analytics dashboard |
| **Backend** | Node.js + Express (`server.ts`) | REST API under `/api/*`, authentication, clash detection and slot-scoring, CSV import, auto-save, AI assistant proxy |
| **Storage** | JSON files in `data/` | Timetable, users, reset tokens, activity logs and chat history (no database to install) |
| **AI (optional)** | Google Gemini (`@google/genai`) | Timetable assistant chat widget |

In development, one process (`npm run dev`) serves both the API and the Vite-powered frontend on a single port. `api/[...route].ts` and `vercel.json` are an optional adapter for deploying to Vercel and are **not used** when running locally.

### Project Structure

```text
Smart-Timetable-Clash-Detector-and-Optimizer/
├── server.ts                 # Express backend + Vite dev middleware / static hosting
├── api/[...route].ts         # Optional Vercel serverless adapter (not used locally)
├── data/                     # JSON "database" (created/updated at runtime)
├── src/
│   ├── components/           # React UI components
│   ├── services/             # Frontend API client
│   ├── shared/               # Clash engine, auth, CSV, auto-save (+ unit tests)
│   ├── types/
│   ├── App.tsx
│   └── main.tsx
├── .env.example              # Optional settings template
├── index.html
├── package.json
└── vite.config.ts
```

---

## How the Clash Detection & Optimization Algorithm Works

1. **Time Interval Normalization:** Converts human-readable slot times (e.g., `09:00 AM - 10:00 AM`) into minutes from midnight (`540` to `600`) for exact mathematical comparison.
2. **Pairwise Conflict Scan:** Compares every pair of classes scheduled on the same day. If their time intervals overlap, the engine checks for shared `faculty`, `room`, or `batch` attributes and records each distinct violation.
3. **Constraint-Satisfying Slot Search:** When resolving a conflicting entry, the optimizer iterates through valid weekday time windows and checks whether the target `faculty`, `room`, and `batch` have zero overlapping entries in that window. Valid candidates are ranked and returned to the frontend.

---

## Run Locally

### Prerequisites
* [Node.js](https://nodejs.org/) **v20.19 or newer** (or v22.12+). Check with `node -v`. Older versions (including v18) will not work because Vite 8 requires a newer Node.
* npm (included with Node.js)

### Quick start

```bash
# 1. Install dependencies (once)
npm install

# 2. Start the app
npm run dev
```

Then open **http://localhost:3000**.

On first launch there are no accounts yet: choose the **Coordinator Setup** tab on the sign-in screen to create the Coordinator account. The app ships with a demo CSE 3rd-semester timetable that contains 3 intentional clashes so you can try the optimizer right away. Faculty and Student accounts can then be created from their own sign-up tabs.

### Optional configuration

Everything works without any configuration. To change settings, copy `.env.example` to `.env` and edit it, then restart the server:

| Variable | Purpose |
| :--- | :--- |
| `GEMINI_API_KEY` | Enables the AI Timetable Assistant. Free key: https://aistudio.google.com/apikey |
| `ADMIN_PASSCODE` | If set, the Coordinator signs in with this passcode instead of creating an account |
| `PORT` | Port to use (default `3000`) |
| `HOST` | Defaults to `127.0.0.1` (only this computer can open the app). Set `0.0.0.0` to allow other devices on your network |
| `GEMINI_MODEL` | Gemini model for the assistant (default `gemini-4-hydrogen`) |

### Production-style run

```bash
npm run build   # creates the optimized frontend in dist/
npm start       # serves dist/ + API at http://localhost:3000
```

### Other commands

| Command | What it does |
| :--- | :--- |
| `npm test` | Runs the unit tests for the clash engine, auth, CSV/auto-save helpers |
| `npm run lint` | Type-checks the whole project with TypeScript |
| `npm run clean` | Deletes the `dist/` build folder |

### Where your data lives

All data is stored as JSON in the `data/` folder (accounts, timetable, logs). To reset the app to a fresh state, stop the server and restore the files in `data/` to `[]` (and `null` for `timetable-autosave-meta.json`), or click **Reset Demo** in the schedule table as Coordinator. Sign-in sessions are kept in browser memory, so refreshing the page signs you out.

### Troubleshooting

* **`Port 3000 is already in use`:** close the other program, or set `PORT=3001` in `.env`.
* **`npm install` fails with an "Unsupported engine" error:** your Node.js is too old. Install the current LTS from https://nodejs.org.
* **PowerShell says "running scripts is disabled" when running `npm`:** use Command Prompt instead, or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.
* **`No production build found in dist/`:** run `npm run build` before `npm start`, or just use `npm run dev`.
* **The AI assistant says the API key is not configured:** add `GEMINI_API_KEY` to `.env` and restart. The rest of the app does not need it.
* **Fonts look different offline:** the UI loads Google Fonts when online and falls back to system fonts otherwise; functionality is unaffected.
