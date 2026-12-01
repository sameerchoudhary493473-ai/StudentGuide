const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const Database = require("better-sqlite3");

const DATABASE_PATH = path.join(__dirname, "data", "first-15-guide.sqlite");
const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = ["Not started", "In progress", "Completed"];

const SAMPLE_TASKS = [
  { id: "ums-login", day: 1, area: "Timetable & UMS", title: "Log in to UMS", status: "Completed", steps: ["Open the UMS sign-in page", "Check that your student account opens", "Sign out on a shared device"], office: "Student Services (sample)", location: "Campus service desk (sample)", hours: "Check with the university", verified: "12 Nov 2026 (sample date; not verified)" },
  { id: "hostel-checkin", day: 1, area: "Hostel", title: "Complete hostel check-in", status: "In progress", steps: ["Confirm your room assignment", "Check in with hostel staff", "Keep your room details somewhere safe"], office: "Hostel Office (sample)", location: "Your residence reception (sample)", hours: "Check with the university", verified: "12 Nov 2026 (sample date; not verified)" },
  { id: "timetable", day: 2, area: "Timetable & UMS", title: "Find your timetable", status: "Not started", steps: ["Open UMS > Timetable", "Note your section and room", "Save a screenshot for offline use"], office: "Academic Support Cell (sample)", location: "Block 32 (sample)", hours: "Check with the university", verified: "12 Nov 2026 (sample date; not verified)" },
  { id: "academic-block", day: 2, area: "Campus", title: "Locate your academic block", status: "Not started", steps: ["Check the building name on your timetable", "Find the block on a campus map", "Allow extra time for your first class"], office: "Campus Information Desk (sample)", location: "Main campus entrance (sample)", hours: "Check with the university", verified: "12 Nov 2026 (sample date; not verified)" },
  { id: "documents", day: 3, area: "Admin", title: "Submit pending documents", status: "Not started", steps: ["Review your admission checklist", "Gather any documents still marked pending", "Ask the admissions team where to submit them"], office: "Admissions Office (sample)", location: "Admissions desk (sample)", hours: "Check with the university", verified: "12 Nov 2026 (sample date; not verified)" },
  { id: "bank-sim", day: 3, area: "Admin", title: "Set up a bank account & SIM", status: "Not started", steps: ["Check which documents you may need", "Compare nearby providers", "Keep personal documents secure"], office: "Student Services (sample)", location: "Student help desk (sample)", hours: "Check with the university", verified: "12 Nov 2026 (sample date; not verified)" },
  { id: "hostel-essentials", day: 5, area: "Hostel", title: "Find dining and daily essentials", status: "Not started", steps: ["Ask where to find dining options", "Locate a nearby shop for essentials", "Save useful campus locations on your phone"], office: "Hostel Office (sample)", location: "Your residence reception (sample)", hours: "Check with the university", verified: "12 Nov 2026 (sample date; not verified)" },
  { id: "student-support", day: 10, area: "Campus", title: "Find student support services", status: "Not started", steps: ["Look up the support services available to students", "Note how to contact the right team", "Ask staff if you are unsure where to start"], office: "Student Support Office (sample)", location: "Campus service desk (sample)", hours: "Check with the university", verified: "12 Nov 2026 (sample date; not verified)" }
];

function initializeDatabase(database) {
  database.pragma("journal_mode = WAL");
  database.pragma("foreign_keys = ON");
  database.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      day INTEGER NOT NULL,
      area TEXT NOT NULL,
      title TEXT NOT NULL,
      default_status TEXT NOT NULL,
      steps_json TEXT NOT NULL,
      office TEXT NOT NULL,
      location TEXT NOT NULL,
      hours TEXT NOT NULL,
      verified TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS task_progress (
      session_id TEXT NOT NULL,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('Not started', 'In progress', 'Completed')),
      checked_steps_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (session_id, task_id)
    );
  `);

  const insertTask = database.prepare(`
    INSERT INTO tasks (id, day, area, title, default_status, steps_json, office, location, hours, verified)
    VALUES (@id, @day, @area, @title, @status, @steps, @office, @location, @hours, @verified)
    ON CONFLICT (id) DO UPDATE SET
      day = excluded.day,
      area = excluded.area,
      title = excluded.title,
      default_status = excluded.default_status,
      steps_json = excluded.steps_json,
      office = excluded.office,
      location = excluded.location,
      hours = excluded.hours,
      verified = excluded.verified
  `);
  const seedTasks = database.transaction(() => {
    SAMPLE_TASKS.forEach(task => insertTask.run({
      ...task,
      steps: JSON.stringify(task.steps)
    }));
  });
  seedTasks();
}

function createApp(options = {}) {
  const databasePath = options.databasePath || DATABASE_PATH;
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });

  const database = new Database(databasePath);
  initializeDatabase(database);

  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "16kb" }));

  function getSessionId(request, response) {
    const sessionId = request.get("x-student-session");
    if (!sessionId || !SESSION_ID_PATTERN.test(sessionId)) {
      response.status(400).json({ error: "A valid anonymous browser session ID is required." });
      return null;
    }
    return sessionId;
  }

  app.get("/api/health", (request, response) => {
    response.json({ status: "ok" });
  });

  app.get("/api/tasks", (request, response) => {
    const sessionId = getSessionId(request, response);
    if (!sessionId) return;

    const rows = database.prepare(`
      SELECT tasks.*, task_progress.status AS saved_status, task_progress.checked_steps_json
      FROM tasks
      LEFT JOIN task_progress
        ON task_progress.task_id = tasks.id AND task_progress.session_id = ?
      ORDER BY tasks.day, tasks.id
    `).all(sessionId);

    response.json({
      tasks: rows.map(row => ({
        id: row.id,
        day: row.day,
        area: row.area,
        title: row.title,
        status: row.saved_status || row.default_status,
        steps: JSON.parse(row.steps_json),
        checkedSteps: row.checked_steps_json ? JSON.parse(row.checked_steps_json) : [],
        office: row.office,
        location: row.location,
        hours: row.hours,
        verified: row.verified
      }))
    });
  });

  app.put("/api/tasks/:taskId/progress", (request, response) => {
    const sessionId = getSessionId(request, response);
    if (!sessionId) return;

    const task = database.prepare("SELECT steps_json FROM tasks WHERE id = ?").get(request.params.taskId);
    if (!task) {
      response.status(404).json({ error: "Task not found." });
      return;
    }

    const { status, checkedSteps } = request.body || {};
    if (!STATUSES.includes(status)) {
      response.status(400).json({ error: "Status must be Not started, In progress, or Completed." });
      return;
    }

    const steps = JSON.parse(task.steps_json);
    if (!Array.isArray(checkedSteps) || checkedSteps.some(index =>
      !Number.isInteger(index) || index < 0 || index >= steps.length
    )) {
      response.status(400).json({ error: "checkedSteps must contain valid step indexes for this task." });
      return;
    }

    const normalizedSteps = [...new Set(checkedSteps)].sort((left, right) => left - right);
    const updatedAt = new Date().toISOString();
    database.prepare(`
      INSERT INTO task_progress (session_id, task_id, status, checked_steps_json, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (session_id, task_id) DO UPDATE SET
        status = excluded.status,
        checked_steps_json = excluded.checked_steps_json,
        updated_at = excluded.updated_at
    `).run(sessionId, request.params.taskId, status, JSON.stringify(normalizedSteps), updatedAt);

    response.json({
      taskId: request.params.taskId,
      status,
      checkedSteps: normalizedSteps,
      updatedAt
    });
  });

  app.delete("/api/progress", (request, response) => {
    const sessionId = getSessionId(request, response);
    if (!sessionId) return;

    database.prepare("DELETE FROM task_progress WHERE session_id = ?").run(sessionId);
    response.status(204).end();
  });

  app.get("/", (request, response) => {
    response.sendFile(path.join(__dirname, "index.html"));
  });

  app.use("/api", (request, response) => {
    response.status(404).json({ error: "API route not found." });
  });
  app.use((request, response) => {
    response.status(404).type("text").send("Not found.");
  });
  app.use((error, request, response, next) => {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500
      ? error.status
      : 500;
    if (status === 500) console.error("Request failed.", error);
    response.status(status).json({
      error: status === 500 ? "Internal server error." : "Invalid request body."
    });
  });

  return { app, database };
}

if (require.main === module) {
  const { app, database } = createApp();
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || "127.0.0.1";
  const server = app.listen(port, host, () => {
    console.log(`First 15 Guide backend running at http://${host}:${port}`);
    console.log(`SQLite database: ${DATABASE_PATH}`);
  });

  function shutDown() {
    server.close(() => {
      database.close();
      process.exit(0);
    });
  }

  process.on("SIGINT", shutDown);
  process.on("SIGTERM", shutDown);
}

module.exports = { createApp };
