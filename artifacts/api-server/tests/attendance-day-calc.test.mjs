import test from "node:test";
import assert from "node:assert/strict";

const API_BASE = process.env.KANAK_API_BASE || "http://127.0.0.1:3000/api";
const REQUIRE_LIVE = process.env.KANAK_REQUIRE_LIVE === "1";

async function checkServerReachable() {
  try {
    const res = await fetch(`${API_BASE}/health`);
    return res.ok;
  } catch {
    return false;
  }
}

test("Attendance Day Calculation & PM Project Member Team Attendance", async (t) => {
  const { calculateAttendanceDay, normalizeGpsPayload } = await import(
    "../src/lib/attendance-helpers.ts"
  );

  // 1. Short shift (< 4h) -> 0 day credit
  const shortRes = calculateAttendanceDay([
    {
      checkInTime: "2026-12-08T03:30:00.000Z",
      checkOutTime: "2026-12-08T06:00:00.000Z",
      projectId: 1,
      projectName: "Site A",
      location: "Main",
      gps: null,
    },
  ]);
  assert.equal(shortRes.checkedIn, false);
  assert.equal(shortRes.status, "short_shift");
  assert.equal(shortRes.dayValue, 0);
  assert.equal(shortRes.hoursWorked, 2.5);

  // 2. Half day (4h <= x < 8h) -> 0.5 day credit
  const halfRes = calculateAttendanceDay([
    {
      checkInTime: "2026-12-08T03:30:00.000Z",
      checkOutTime: "2026-12-08T08:30:00.000Z",
      projectId: 1,
      projectName: "Site A",
      location: "Main",
      gps: null,
    },
  ]);
  assert.equal(halfRes.status, "half_day");
  assert.equal(halfRes.dayValue, 0.5);
  assert.equal(halfRes.hoursWorked, 5);

  // 3. Full day across split IN/OUT sessions (4.5h + 4h = 8.5h) -> 1.0 day credit
  const fullSplitRes = calculateAttendanceDay([
    {
      checkInTime: "2026-12-08T03:30:00.000Z",
      checkOutTime: "2026-12-08T08:00:00.000Z",
      projectId: 1,
      projectName: "Site A",
      location: "Main",
      gps: null,
    },
    {
      checkInTime: "2026-12-08T09:00:00.000Z",
      checkOutTime: "2026-12-08T13:00:00.000Z",
      projectId: 1,
      projectName: "Site A",
      location: "Main",
      gps: null,
    },
  ]);
  assert.equal(fullSplitRes.status, "full_day");
  assert.equal(fullSplitRes.dayValue, 1);
  assert.equal(fullSplitRes.hoursWorked, 8.5);
  assert.equal(fullSplitRes.sessionsCount, 2);

  // 4. Open session -> on_duty
  const now = new Date("2026-12-08T07:00:00.000Z");
  const openRes = calculateAttendanceDay(
    [
      {
        checkInTime: "2026-12-08T04:00:00.000Z",
        checkOutTime: null,
        projectId: 1,
        projectName: "Site A",
        location: "Main",
        gps: null,
      },
    ],
    now
  );
  assert.equal(openRes.checkedIn, true);
  assert.equal(openRes.status, "on_duty");
  assert.equal(openRes.totalMinutes, 180);

  // 5. GPS payload normalization supports both mobile lat/lng and desktop gpsCoordinates
  assert.equal(normalizeGpsPayload({ latitude: "19.1", longitude: "72.8" }), "19.1, 72.8");
  assert.equal(normalizeGpsPayload({ gpsCoordinates: "12.97, 77.59" }), "12.97, 77.59");

  // 6. Live API check for PM project-member attendance endpoint
  const online = await checkServerReachable();
  if (!online) {
    if (REQUIRE_LIVE) {
      assert.fail(`Live API server at ${API_BASE} was unreachable`);
    }
    t.skip(`API server at ${API_BASE} is not running`);
    return;
  }

  const projectsRes = await fetch(`${API_BASE}/projects`, { headers: { "x-user-id": "1" } });
  assert.equal(projectsRes.status, 200);
  const projects = await projectsRes.json();
  const pid = projects?.[0]?.id;
  if (pid) {
    const teamRes = await fetch(`${API_BASE}/attendance/team?projectId=${pid}`, {
      headers: { "x-user-id": "1" },
    });
    assert.equal(teamRes.status, 200);
    const members = await teamRes.json();
    assert.ok(Array.isArray(members), "Expected array from /api/attendance/team");
    for (const m of members) {
      assert.ok("dayValue" in m, "Expected dayValue on team member attendance");
      assert.ok("dayLabel" in m, "Expected dayLabel on team member attendance");
      assert.ok("status" in m, "Expected status on team member attendance");
    }
  }

  const historyRes = await fetch(`${API_BASE}/attendance/history?days=30`, {
    headers: { "x-user-id": "1" },
  });
  assert.equal(historyRes.status, 200);
  const historyBody = await historyRes.json();
  assert.equal(historyBody.days, 30);
  assert.ok(historyBody.summary && typeof historyBody.summary.totalDays === "number");
  assert.ok(Array.isArray(historyBody.records));
});
