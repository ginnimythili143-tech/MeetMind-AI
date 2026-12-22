# MeetMind AI – AI Powered Meeting Summarization and Task Tracking System

A clean, modern, and easy-to-use web application designed for a BTech AI-ML college project. Convert live meeting speech into text, generate structured AI summaries, automatically extract tasks, and track them from **Pending** to **Completed**—with **no login or authentication required**.

## Quick Start (Zero Setup)

Open [index.html](index.html) directly in **Google Chrome** or **Microsoft Edge**.

- Live microphone **Speech-to-Text** works via the browser Web Speech API.
- **Demo Mode** runs smart local transcript analysis immediately, clearly labeled with sample meetings.
- Meetings, summaries, and tasks persist automatically in browser `localStorage`.

> **Tip for Microphone Permissions:** Opening via `http://localhost` (e.g., `node server.js` or VS Code Live Server) lets Chrome/Edge remember your microphone permission permanently.

## Running with the Secure Backend (AI + Optional Supabase)

The included zero-dependency backend (`server.js`, requires Node.js 18+) keeps API keys strictly on the server—never exposed in frontend code.

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Add **either** `GEMINI_API_KEY` or `OPENAI_API_KEY` to `.env`.
3. *(Optional)* To save data permanently in **Supabase**:
   - Run `supabase/schema.sql` in your Supabase SQL Editor.
   - Add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_ANON_KEY`) to `.env`.
4. Start the server:
   ```bash
   node server.js
   ```
5. Open `http://localhost:3000`.

## End-to-End Workflow

1. Open the website (Landing Page).
2. Click **Get Started**.
3. View the **Dashboard** (Total Meetings, Total Summaries, Total Tasks, Pending Tasks, Completed Tasks).
4. Click **Start New Meeting**.
5. Speak through your microphone (or paste/type text, or load a sample meeting).
6. Watch live **speech-to-text** transcription appear automatically.
7. Click **Generate AI Summary**.
8. Review, edit, or regenerate the structured summary (Overview, Short Summary, Discussion Points, Key Decisions, Conclusions).
9. View automatically **Extracted Tasks** (with priority, assignee if mentioned, deadline if mentioned—never invented).
10. Open **Task Tracking** to add, edit, delete, filter, and track tasks.
11. Update task statuses between **Pending**, **In Progress**, and **Completed**.

## Project Structure

- `index.html` — Landing page, sidebar app shell, and modals
- `css/styles.css` — Clean white UI with blue & purple accents (fully responsive)
- `js/icons.js` — Inline SVG icons (works offline)
- `js/sample-data.js` — Seed demo meetings and sample transcripts
- `js/analyzer.js` — Smart local Demo Mode analyzer & backend AI response normalizer
- `js/storage.js` — LocalStorage + optional Supabase persistence adapter
- `js/speech.js` — Web Speech API live microphone controller
- `js/app.js` — Navigation, views, modals, and workflow controller
- `server.js` — Zero-dependency Node.js backend for secure Gemini/OpenAI & Supabase integration
- `supabase/schema.sql` — Supabase tables and prototype RLS policies
