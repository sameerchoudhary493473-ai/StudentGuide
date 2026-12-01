const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { createApp } = require("../server");

const firstSession = "a232a9ad-4715-42ef-83d6-bdb3a3b8c20b";
const secondSession = "c2103f7d-2f4a-4a2d-b9a0-45b7e384d1fc";
let temporaryDirectory;
let database;
let server;
let baseUrl;

before(async () => {
  temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "first-15-guide-"));
  const application = createApp({ databasePath: path.join(temporaryDirectory, "test.sqlite") });
  database = application.database;
  server = application.app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  if (database) database.close();
  if (temporaryDirectory) fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});

function sessionHeaders(sessionId) {
  return { "X-Student-Session": sessionId };
}

test("loads seeded tasks with independent progress for each anonymous session", async () => {
  const firstResponse = await fetch(`${baseUrl}/api/tasks`, { headers: sessionHeaders(firstSession) });
  assert.equal(firstResponse.status, 200);
  const firstData = await firstResponse.json();
  assert.equal(firstData.tasks.length, 8);
  assert.equal(firstData.tasks.find(task => task.id === "timetable").status, "Not started");
  assert.deepEqual(firstData.tasks.find(task => task.id === "timetable").checkedSteps, []);

  const updateResponse = await fetch(`${baseUrl}/api/tasks/timetable/progress`, {
    method: "PUT",
    headers: { ...sessionHeaders(firstSession), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "In progress", checkedSteps: [2, 0, 0] })
  });
  assert.equal(updateResponse.status, 200);
  assert.deepEqual((await updateResponse.json()).checkedSteps, [0, 2]);

  const updatedResponse = await fetch(`${baseUrl}/api/tasks`, { headers: sessionHeaders(firstSession) });
  const updatedData = await updatedResponse.json();
  assert.equal(updatedData.tasks.find(task => task.id === "timetable").status, "In progress");

  const isolatedResponse = await fetch(`${baseUrl}/api/tasks`, { headers: sessionHeaders(secondSession) });
  const isolatedData = await isolatedResponse.json();
  assert.equal(isolatedData.tasks.find(task => task.id === "timetable").status, "Not started");
});

test("rejects missing sessions, invalid statuses, invalid steps, and unknown task IDs", async () => {
  const missingSession = await fetch(`${baseUrl}/api/tasks`);
  assert.equal(missingSession.status, 400);

  const invalidStatus = await fetch(`${baseUrl}/api/tasks/timetable/progress`, {
    method: "PUT",
    headers: { ...sessionHeaders(firstSession), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "Done", checkedSteps: [] })
  });
  assert.equal(invalidStatus.status, 400);

  const invalidStep = await fetch(`${baseUrl}/api/tasks/timetable/progress`, {
    method: "PUT",
    headers: { ...sessionHeaders(firstSession), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "Completed", checkedSteps: [99] })
  });
  assert.equal(invalidStep.status, 400);

  const unknownTask = await fetch(`${baseUrl}/api/tasks/missing/progress`, {
    method: "PUT",
    headers: { ...sessionHeaders(firstSession), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "Completed", checkedSteps: [] })
  });
  assert.equal(unknownTask.status, 404);
});
