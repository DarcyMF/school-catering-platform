# School Catering Platform

A web app that runs weekly meal orders for after-school tutoring sessions, from student requests to caterer delivery. I built it in 2026 for an operations engineering competition.

![Admin dashboard](docs/dashboard.png)

All people, schools and caterers in this repo are made up.

## What it does

- **Students** pick a meal for the week, see only meals that fit their dietary needs, and mark themselves absent.
- **Staff** check their sessions and record deliveries.
- **Admins** approve requests, generate orders for each session and track caterer quality.
- Orders skip absent students and flag anyone with no suitable meal.
- Optional AI features use the Claude API, and are off without a key.

## Built with

React, TypeScript, Vite and Tailwind on the front end. Python, FastAPI and SQLAlchemy on the back end, using SQLite locally with an optional sync to Supabase (Postgres).

## Run it

You need Node and Python 3.11 or newer.

```bash
npm install
python3 -m venv venv && source venv/bin/activate
pip install -r backend/requirements.txt
python backend/seed_from_csv.py
python -m uvicorn backend.main:app --port 8001
```

In a second terminal:

```bash
npm run dev
```

Open http://localhost:5173 and sign in with the password `demo1234`:

| Role | Email |
|---|---|
| Admin | `admin@example.com` |
| Staff | `alex@example.com` |
| Student | `student001@example.com` |

## Known gaps

- The logins are for the demo only and aren't secure enough for real use.
- `npm run typecheck` still reports some TypeScript errors. The build works.
