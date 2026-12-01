# First 15 Guide

A web prototype for helping new students navigate their first 15 days. It includes a dashboard, day-by-day checklist, area overviews, task details, help routes, and progress summaries, backed by an Express API and SQLite database.

## Requirements

- Node.js 20 or newer

## Run locally

```sh
npm install
npm start
```

Open <http://127.0.0.1:3000>. The server creates `data/first-15-guide.sqlite` on first launch and stores tasks and checklist progress there. Progress is kept separate per browser using a random anonymous ID in local storage; there are no accounts. Keep using the same browser profile to see its saved progress.

## API

- `GET /api/health` — backend status
- `GET /api/tasks` — sample tasks and progress for the requesting browser
- `PUT /api/tasks/:taskId/progress` — save a task status and checked steps
- `DELETE /api/progress` — clear progress for the requesting browser

Task and progress requests require an `X-Student-Session` UUID header. The web app creates and stores this ID automatically. It is an anonymous prototype identifier, not authentication.

Run the API tests with `npm test`.

## Sample content and limitations

All tasks, offices, locations, and hours are placeholders and must be verified through official university channels. The app does not connect to UMS, authenticate students, or transmit personal student data.

This local prototype is not production-ready; do not use it to store real student records.
\n