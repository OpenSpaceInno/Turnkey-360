import test from "node:test";
import assert from "node:assert/strict";
import {
  parseLeadershipAssignments,
  isProjectVisibleToUser,
} from "../src/lib/project-visibility.ts";

const sampleProjectA = {
  id: 101,
  projectManagerId: 10,
  siteEngineerId: 11,
  siteSupervisorId: 12,
  qaEngineerId: 13,
  storekeeperId: 14,
  subcontractorId: 15,
  accountantId: 16,
  procurementOfficerId: 17,
  salesManagerId: 18,
  clientPmcId: 19,
  createdById: 1,
  leadershipAssignments: JSON.stringify({ safety_officer: 25 }),
};

const sampleProjectB = {
  id: 102,
  projectManagerId: 99,
  accountantId: 99,
  createdById: 1,
  leadershipAssignments: null,
};

test("parseLeadershipAssignments parses JSON strings, objects, and rejects malformed values", () => {
  assert.deepEqual(parseLeadershipAssignments('{"safety_officer":25,"bad":"nope"}'), {
    safety_officer: 25,
  });
  assert.deepEqual(parseLeadershipAssignments({ custom_pm: "42", zero: 0 }), {
    custom_pm: 42,
  });
  assert.deepEqual(parseLeadershipAssignments("not-json"), {});
  assert.deepEqual(parseLeadershipAssignments(null), {});
});

test("isProjectVisibleToUser enforces strict role-matched scoping across roles", () => {
  // Admin & sales_manager see all projects unless forceAssignedOnly = true
  assert.equal(isProjectVisibleToUser(sampleProjectB, { id: 1, activeRole: "admin" }), true);
  assert.equal(isProjectVisibleToUser(sampleProjectB, { id: 1, activeRole: "sales_manager" }), true);
  assert.equal(
    isProjectVisibleToUser(sampleProjectB, { id: 18, activeRole: "sales_manager" }, true),
    false
  );

  // Accountant sees ONLY assigned project A, not B
  assert.equal(isProjectVisibleToUser(sampleProjectA, { id: 16, activeRole: "accountant" }), true);
  assert.equal(isProjectVisibleToUser(sampleProjectB, { id: 16, activeRole: "accountant" }), false);

  // New/unassigned Project Manager sees zero unassigned projects
  assert.equal(
    isProjectVisibleToUser(sampleProjectA, { id: 500, activeRole: "project_manager" }),
    false
  );
  assert.equal(
    isProjectVisibleToUser(sampleProjectA, { id: 10, activeRole: "project_manager" }),
    true
  );

  // Site Engineer assigned as PM on another project is isolated when acting as engineer
  assert.equal(isProjectVisibleToUser(sampleProjectA, { id: 11, activeRole: "engineer" }), true);
  assert.equal(isProjectVisibleToUser(sampleProjectB, { id: 11, activeRole: "engineer" }), false);

  // Dynamic/custom role isolation via leadershipAssignments
  assert.equal(
    isProjectVisibleToUser(sampleProjectA, { id: 25, activeRole: "safety_officer" }),
    true
  );
  assert.equal(
    isProjectVisibleToUser(sampleProjectB, { id: 25, activeRole: "safety_officer" }),
    false
  );
  assert.equal(
    isProjectVisibleToUser(sampleProjectA, { id: 999, activeRole: "custom_unassigned_role" }),
    false
  );

  // QA Engineer isolation via qaEngineerId
  assert.equal(isProjectVisibleToUser(sampleProjectA, { id: 13, activeRole: "qa_engineer" }), true);
  assert.equal(isProjectVisibleToUser(sampleProjectB, { id: 13, activeRole: "qa_engineer" }), false);
});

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

test("Live API RBAC and role/project isolation regression checks", async (t) => {
  const online = await checkServerReachable();
  if (!online) {
    if (REQUIRE_LIVE) {
      assert.fail(`Live API server at ${API_BASE} was unreachable`);
    }
    t.skip(`API server at ${API_BASE} is not running (set KANAK_REQUIRE_LIVE=1 to enforce)`);
    return;
  }

  // Fetch user list to locate admin and a non-admin user
  const usersRes = await fetch(`${API_BASE}/users`, { headers: { "x-user-id": "1" } });
  assert.equal(usersRes.status, 200);
  const users = await usersRes.json();
  assert.ok(Array.isArray(users) && users.length > 0);

  const nonAdmin = users.find((u) => u.activeRole !== "admin" && !u.roles?.includes("admin"));
  if (nonAdmin) {
    // 1. Non-admin cannot create custom roles
    const roleCreateRes = await fetch(`${API_BASE}/roles`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": String(nonAdmin.id),
      },
      body: JSON.stringify({ key: "rogue_role", label: "Rogue Role", modules: [] }),
    });
    assert.equal(roleCreateRes.status, 403);

    // 2. Non-admin cannot switch to an unassigned role ("admin")
    const switchRes = await fetch(`${API_BASE}/auth/switch-role`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": String(nonAdmin.id),
      },
      body: JSON.stringify({ role: "admin" }),
    });
    assert.equal(switchRes.status, 403);

    // 3. Non-accountant / non-admin (if not accountant) gets 403 on statutory GSTR-1 JSON
    if (nonAdmin.activeRole !== "accountant") {
      const gstRes = await fetch(`${API_BASE}/compliance/gstr1-json`, {
        headers: { "x-user-id": String(nonAdmin.id) },
      });
      assert.equal(gstRes.status, 403);
    }
  }

  // 4. Unassigned synthetic/high user ID scoped check: verify admin projects vs non-existent/unassigned user
  const adminProjectsRes = await fetch(`${API_BASE}/projects`, {
    headers: { "x-user-id": "1" },
  });
  assert.equal(adminProjectsRes.status, 200);
  const adminProjects = await adminProjectsRes.json();
  if (adminProjects.length > 0 && nonAdmin) {
    const hiddenProject = adminProjects.find((p) => {
      const uid = Number(nonAdmin.id);
      return (
        Number(p.projectManagerId) !== uid &&
        Number(p.siteEngineerId) !== uid &&
        Number(p.accountantId) !== uid &&
        Number(p.procurementOfficerId) !== uid &&
        Number(p.storekeeperId) !== uid &&
        Number(p.siteSupervisorId) !== uid &&
        Number(p.qaEngineerId) !== uid &&
        Number(p.subcontractorId) !== uid &&
        Number(p.clientPmcId) !== uid
      );
    });

    if (hiddenProject && nonAdmin.activeRole !== "sales_manager") {
      const mbRes = await fetch(
        `${API_BASE}/measurement-books?projectId=${hiddenProject.id}`,
        { headers: { "x-user-id": String(nonAdmin.id) } }
      );
      assert.equal(mbRes.status, 403);

      const retRes = await fetch(
        `${API_BASE}/commercial-billing/retention?projectId=${hiddenProject.id}`,
        { headers: { "x-user-id": String(nonAdmin.id) } }
      );
      assert.equal(retRes.status, 403);

      const budgetWriteRes = await fetch(
        `${API_BASE}/projects/${hiddenProject.id}/budget`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-user-id": String(nonAdmin.id),
          },
          body: JSON.stringify({ costCode: "TEST-01", description: "Probe", budgeted: 100 }),
        }
      );
      assert.equal(budgetWriteRes.status, 403);
    }
  }

  // 5. Public healthz endpoint responds 200, invalid numeric IDs return 400 (not 500 NaN crash), empty PATCH returns 200/404 (not 500)
  const healthzRes = await fetch(`${API_BASE}/healthz`);
  assert.equal(healthzRes.status, 200);

  const nanProjRes = await fetch(`${API_BASE}/projects/not-a-number`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "x-user-id": "1" },
    body: JSON.stringify({ name: "x" }),
  });
  assert.equal(nanProjRes.status, 400);

  if (adminProjects.length > 0) {
    const pid = adminProjects[0].id;
    const emptyPatchRes = await fetch(`${API_BASE}/projects/${pid}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-user-id": "1" },
      body: JSON.stringify({}),
    });
    assert.equal(emptyPatchRes.status, 200);

    // 6. Approvals summary returns arrays (expenses use valid status column, no crash)
    const approvalsRes = await fetch(`${API_BASE}/approvals/summary`, {
      headers: { "x-user-id": "1" },
    });
    assert.equal(approvalsRes.status, 200);
    const approvalsJson = await approvalsRes.json();
    assert.ok(Array.isArray(approvalsJson.expenses));
    assert.ok(Array.isArray(approvalsJson.materialRequests));

    // 7. CPM schedule returns linked tasks with computed critical path
    const cpmRes = await fetch(`${API_BASE}/enterprise/projects/${pid}/cpm-schedule`, {
      headers: { "x-user-id": "1" },
    });
    assert.equal(cpmRes.status, 200);
    const cpmJson = await cpmRes.json();
    assert.equal(cpmJson.success, true);
    assert.ok(cpmJson.data.projectDurationDays > 0);

    // 8. System roles and RBAC matrix include 11th role "qa_engineer"
    const rolesRes = await fetch(`${API_BASE}/roles`, { headers: { "x-user-id": "1" } });
    assert.equal(rolesRes.status, 200);
    const rolesList = await rolesRes.json();
    assert.ok(Array.isArray(rolesList));
    assert.ok(
      rolesList.some((r) => r.key === "qa_engineer"),
      "Expected qa_engineer role in GET /api/roles"
    );

    const matrixRes = await fetch(`${API_BASE}/enterprise/rbac/matrix`, {
      headers: { "x-user-id": "1" },
    });
    assert.equal(matrixRes.status, 200);
    const matrixJson = await matrixRes.json();
    assert.equal(matrixJson.success, true);
    assert.ok(
      matrixJson.data?.roles?.some((r) => r.role === "qa_engineer" || r.key === "qa_engineer") ||
        JSON.stringify(matrixJson).includes("qa_engineer"),
      "Expected qa_engineer in RBAC matrix"
    );

    // 9. QA / non-commercial role isolation: allowed site/quality endpoints, blocked commercial retention
    const nonCommercialUser =
      users.find((u) => u.activeRole === "qa_engineer") ||
      users.find((u) =>
        ["engineer", "supervisor", "storekeeper", "subcontractor"].includes(String(u.activeRole))
      );
    if (nonCommercialUser) {
      const ncHeaders = {
        "Content-Type": "application/json",
        "x-user-id": String(nonCommercialUser.id),
      };
      if (nonCommercialUser.activeRole === "qa_engineer") {
        const qaChecklistRes = await fetch(`${API_BASE}/quality/checklists?projectId=${pid}`, {
          headers: ncHeaders,
        });
        assert.ok([200, 403].includes(qaChecklistRes.status));
      }
      const qaRetentionRes = await fetch(`${API_BASE}/commercial-billing/retention?projectId=${pid}`, {
        headers: ncHeaders,
      });
      assert.equal(qaRetentionRes.status, 403);
    }

    // 10. Real-time workflow performance & SLA scorecard endpoint
    const perfRes = await fetch(`${API_BASE}/performance/realtime?projectId=${pid}`, {
      headers: { "x-user-id": "1" },
    });
    assert.equal(perfRes.status, 200);
    const perfJson = await perfRes.json();
    assert.ok(Array.isArray(perfJson.roleScorecards), "Expected roleScorecards array");
    assert.ok(
      perfJson.roleScorecards.some((s) => s.role === "qa_engineer"),
      "Expected qa_engineer scorecard in realtime performance"
    );
    assert.ok(perfJson.bottlenecks && typeof perfJson.bottlenecks === "object");
    assert.ok(typeof perfJson.overallTeamScore === "number");

    // 11. Expense state-transition & rejection workflow
    const accountantUser = users.find((u) => u.activeRole === "accountant");
    const accProj =
      (accountantUser &&
        adminProjects.find((p) => Number(p.accountantId) === Number(accountantUser.id))) ||
      adminProjects[0];
    const expCreateRes = await fetch(`${API_BASE}/expenses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-id": "1" },
      body: JSON.stringify({
        projectId: accProj.id,
        description: "[TEST] Unapproved Petty Cash Probe",
        category: "Site Consumables",
        amount: 450,
        date: new Date().toISOString().slice(0, 10),
      }),
    });
    assert.ok([200, 201].includes(expCreateRes.status));
    const createdExp = await expCreateRes.json();
    const expId = createdExp.id || createdExp.data?.id;
    assert.ok(expId, "Expected created expense ID");

    // Non-admin (Accountant) settling before PM approval must fail (400; or 403 if unassigned)
    if (accountantUser) {
      const prematureSettle = await fetch(`${API_BASE}/expenses/${expId}/settle`, {
        method: "POST",
        headers: { "x-user-id": String(accountantUser.id) },
      });
      assert.ok([400, 403].includes(prematureSettle.status));
    }

    // Rejecting pending expense succeeds (200)
    const rejectExpRes = await fetch(`${API_BASE}/expenses/${expId}/reject`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-id": "1" },
      body: JSON.stringify({ reason: "Automated test rejection" }),
    });
    assert.equal(rejectExpRes.status, 200);
    const rejectedExp = await rejectExpRes.json();
    assert.equal(rejectedExp.status, "rejected");

    // 12. Measurement Book submit -> verify -> convert-to-ra-bill end-to-end rollup
    const mbCreateRes = await fetch(`${API_BASE}/measurement-books`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-id": "1" },
      body: JSON.stringify({
        projectId: pid,
        date: new Date().toISOString().slice(0, 10),
        items: [
          {
            description: "[TEST] Blockwork Partition",
            nos: 1,
            length: 10,
            breadth: 2,
            depth: 1,
            unit: "Sqm",
            rate: 100,
          },
        ],
      }),
    });
    assert.ok([200, 201].includes(mbCreateRes.status));
    const createdMb = await mbCreateRes.json();
    const mbId = createdMb.id || createdMb.data?.id;
    assert.ok(mbId, "Expected Measurement Book ID");

    const mbSubmitRes = await fetch(`${API_BASE}/measurement-books/${mbId}/submit`, {
      method: "POST",
      headers: { "x-user-id": "1" },
    });
    assert.equal(mbSubmitRes.status, 200);

    const mbVerifyRes = await fetch(`${API_BASE}/measurement-books/${mbId}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-id": "1" },
      body: JSON.stringify({}),
    });
    assert.equal(mbVerifyRes.status, 200);

    const mbConvertRes = await fetch(`${API_BASE}/measurement-books/${mbId}/convert-to-ra-bill`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-id": "1" },
      body: JSON.stringify({ grossAmount: 2000, milestone: "[TEST] MB Rollup Milestone" }),
    });
    assert.ok([200, 201].includes(mbConvertRes.status));
    const converted = await mbConvertRes.json();
    const firstBillId = converted.raBill?.id || converted.id;
    assert.ok(firstBillId, "Expected generated RA Bill from MB conversion");

    // Duplicate MB -> RA conversion must be idempotent (alreadyConverted: true, same raBill.id) or 400
    const dupConvertRes = await fetch(`${API_BASE}/measurement-books/${mbId}/convert-to-ra-bill`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-id": "1" },
      body: JSON.stringify({ grossAmount: 2000 }),
    });
    const dupBody = await dupConvertRes.json();
    assert.ok(
      dupConvertRes.status === 400 || (dupConvertRes.status === 200 && dupBody.alreadyConverted === true && dupBody.raBill?.id === firstBillId),
      "Expected duplicate MB conversion to either reject (400) or return idempotent alreadyConverted record"
    );

    // 13. Persisted MySQL notifications include link + notificationType when workflow fires
    const pmProj = adminProjects.find((p) => Number(p.projectManagerId) > 1);
    if (pmProj) {
      const notifExpRes = await fetch(`${API_BASE}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-user-id": "1" },
        body: JSON.stringify({
          projectId: pmProj.id,
          description: "[TEST] Notification Persistence Probe",
          category: "Site Consumables",
          amount: 120,
          date: new Date().toISOString().slice(0, 10),
        }),
      });
      assert.ok([200, 201].includes(notifExpRes.status));
      const notifExpJson = await notifExpRes.json();
      const notifExpId = notifExpJson.id || notifExpJson.data?.id;
      if (notifExpId) {
        await fetch(`${API_BASE}/expenses/${notifExpId}/reject`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-user-id": "1" },
          body: JSON.stringify({ reason: "Cleanup test probe" }),
        });
      }

      const notifsRes = await fetch(`${API_BASE}/notifications`, {
        headers: { "x-user-id": String(pmProj.projectManagerId) },
      });
      assert.equal(notifsRes.status, 200);
      const notifs = await notifsRes.json();
      assert.ok(Array.isArray(notifs));
      const expenseNotif = notifs.find(
        (n) =>
          (n.notificationType === "expense" || n.type === "expense") &&
          String(n.message || "").includes("Notification Persistence Probe") &&
          typeof n.link === "string" &&
          n.link.startsWith("/")
      );
      assert.ok(expenseNotif, "Expected persisted DB notification with link & notificationType after expense creation");
    }

    // 14. Financial vendor-invoices endpoint rejects non-commercial field/viewer roles (403)
    const restrictedFinUser = users.find((u) =>
      ["viewer", "supervisor", "qa_engineer", "engineer", "storekeeper", "subcontractor"].includes(String(u.activeRole))
    );
    if (restrictedFinUser) {
      const viRes = await fetch(`${API_BASE}/vendor-invoices`, {
        headers: { "x-user-id": String(restrictedFinUser.id) },
      });
      assert.equal(viRes.status, 403);
    }

    // 15. Invalid non-numeric query projectId=abc returns 400 cleanly (not 200 or 500)
    const badQueryWoRes = await fetch(`${API_BASE}/commercial-billing/work-orders?projectId=abc`, {
      headers: { "x-user-id": "1" },
    });
    assert.equal(badQueryWoRes.status, 400);

    const badQueryNcrRes = await fetch(`${API_BASE}/quality/ncr?projectId=abc`, {
      headers: { "x-user-id": "1" },
    });
    assert.equal(badQueryNcrRes.status, 400);

    // 16. Switched-persona admin (activeRole: "viewer") gets 403 on admin/finance write routes
    const adminUser = users.find((u) => Number(u.id) === 1) || users.find((u) => u.activeRole === "admin");
    if (adminUser && adminUser.activeRole === "admin") {
      try {
        const toViewer = await fetch(`${API_BASE}/auth/switch-role`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-user-id": String(adminUser.id) },
          body: JSON.stringify({ role: "viewer" }),
        });
        assert.equal(toViewer.status, 200);

        const roleWriteAsViewer = await fetch(`${API_BASE}/roles`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-user-id": String(adminUser.id) },
          body: JSON.stringify({ key: "temp_blocked_role", label: "Temp", modules: [] }),
        });
        assert.equal(roleWriteAsViewer.status, 403);

        const expenseApproveAsViewer = await fetch(`${API_BASE}/expenses/${expId}/approve`, {
          method: "POST",
          headers: { "x-user-id": String(adminUser.id) },
        });
        assert.equal(expenseApproveAsViewer.status, 403);
      } finally {
        await fetch(`${API_BASE}/auth/switch-role`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-user-id": String(adminUser.id) },
          body: JSON.stringify({ role: "admin" }),
        });
      }
    }

    // 17. Double PO inspect is blocked (400) after first acceptance
    const vendorsRes = await fetch(`${API_BASE}/vendors`, { headers: { "x-user-id": "1" } });
    if (vendorsRes.ok) {
      const vendorsList = await vendorsRes.json();
      const firstVendor = Array.isArray(vendorsList) ? vendorsList[0] : vendorsList?.vendors?.[0];
      if (firstVendor) {
        const poCreateRes = await fetch(`${API_BASE}/purchase-orders`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-user-id": "1" },
          body: JSON.stringify({
            projectId: pid,
            vendorId: firstVendor.id,
            description: "[TEST] Double Inspect Guard Probe",
            totalAmount: 0,
            status: "received",
          }),
        });
        assert.ok([200, 201].includes(poCreateRes.status));
        const createdPo = await poCreateRes.json();

        const firstInspect = await fetch(`${API_BASE}/purchase-orders/${createdPo.id}/inspect`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-user-id": "1" },
          body: JSON.stringify({ passed: true, quantityReceived: 1, notes: "First test inspect" }),
        });
        assert.equal(firstInspect.status, 200);

        const secondInspect = await fetch(`${API_BASE}/purchase-orders/${createdPo.id}/inspect`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-user-id": "1" },
          body: JSON.stringify({ passed: true, quantityReceived: 1, notes: "Duplicate inspect should fail" }),
        });
        assert.equal(secondInspect.status, 400);
      }
    }

    // 18. Dashboard summary returns 200 OK on MySQL (no ::int/::text crash) with leadsByStatus & leadFunnel
    const dashRes = await fetch(`${API_BASE}/dashboard/summary`, {
      headers: { "x-user-id": "1" },
    });
    assert.equal(dashRes.status, 200);
    const dashJson = await dashRes.json();
    assert.ok(Array.isArray(dashJson.leadsByStatus), "Expected leadsByStatus array");
    assert.ok(Array.isArray(dashJson.leadFunnel), "Expected leadFunnel array");

    // 19. Project detail includes raBills array and handles blank optional date strings cleanly
    const projDetailRes = await fetch(`${API_BASE}/projects/${pid}`, {
      headers: { "x-user-id": "1" },
    });
    assert.equal(projDetailRes.status, 200);
    const projDetail = await projDetailRes.json();
    assert.ok(Array.isArray(projDetail.raBills), "Expected raBills array on GET /projects/:id");

    const projBlankDatePatch = await fetch(`${API_BASE}/projects/${pid}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-user-id": "1" },
      body: JSON.stringify({ endDate: projDetail.endDate ?? "" }),
    });
    assert.equal(projBlankDatePatch.status, 200);

    // 20. Workers & Equipment PATCH safely ignore ISO updatedAt round-trips on MySQL DATETIME
    const workersListRes = await fetch(`${API_BASE}/workers?projectId=${pid}`, {
      headers: { "x-user-id": "1" },
    });
    assert.equal(workersListRes.status, 200);
    const workersList = await workersListRes.json();
    if (Array.isArray(workersList) && workersList.length > 0) {
      const w0 = workersList[0];
      const wPatchRes = await fetch(`${API_BASE}/workers/${w0.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-user-id": "1" },
        body: JSON.stringify({ ...w0, updatedAt: new Date().toISOString() }),
      });
      assert.equal(wPatchRes.status, 200);
    }

    const eqListRes = await fetch(`${API_BASE}/equipment?projectId=${pid}`, {
      headers: { "x-user-id": "1" },
    });
    assert.equal(eqListRes.status, 200);
    const eqList = await eqListRes.json();
    if (Array.isArray(eqList) && eqList.length > 0) {
      const e0 = eqList[0];
      const eqPatchRes = await fetch(`${API_BASE}/equipment/${e0.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-user-id": "1" },
        body: JSON.stringify({ ...e0, updatedAt: new Date().toISOString() }),
      });
      assert.equal(eqPatchRes.status, 200);
    }

    // 21. Empty PATCH payloads on task-templates return 200 cleanly (no Drizzle "No values to set" 500)
    const tplListRes = await fetch(`${API_BASE}/task-templates`, {
      headers: { "x-user-id": "1" },
    });
    assert.equal(tplListRes.status, 200);
    const tplList = await tplListRes.json();
    if (Array.isArray(tplList) && tplList.length > 0) {
      const emptyTplPatch = await fetch(`${API_BASE}/task-templates/${tplList[0].id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-user-id": "1" },
        body: JSON.stringify({}),
      });
      assert.equal(emptyTplPatch.status, 200);
      const emptyTplJson = await emptyTplPatch.json();
      assert.equal(typeof emptyTplJson.itemCount, "number");
    }

    // 22. Client RFI created as "submitted" can be responded to by non-admin PM (no 400 deadlock)
    const projPmUser =
      pmProj &&
      users.find((u) => Number(u.id) === Number(pmProj.projectManagerId) && u.activeRole === "project_manager");
    const rfiTargetProjectId = projPmUser ? pmProj.id : pid;
    const rfiRespondActorId = projPmUser ? String(projPmUser.id) : "1";
    const rfiCreateRes = await fetch(`${API_BASE}/client-portal/rfis`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-id": "1" },
      body: JSON.stringify({
        projectId: rfiTargetProjectId,
        subject: "[TEST] RFI Transition Probe",
        question: "Confirm floor skirting detail.",
        priority: "medium",
      }),
    });
    assert.ok([200, 201].includes(rfiCreateRes.status));
    const createdRfi = await rfiCreateRes.json();
    assert.equal(createdRfi.status, "submitted");

    const rfiRespondRes = await fetch(`${API_BASE}/client-portal/rfis/${createdRfi.id}/respond`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-user-id": rfiRespondActorId },
      body: JSON.stringify({ response: "Automated test architectural response", status: "responded" }),
    });
    assert.equal(rfiRespondRes.status, 200);

    // 23. Enterprise takeoffs & meetings projectId 400 validation
    const takeoffsRes = await fetch(`${API_BASE}/enterprise/projects/${pid}/takeoffs`, {
      headers: { "x-user-id": "1" },
    });
    assert.equal(takeoffsRes.status, 200);
    const takeoffsJson = await takeoffsRes.json();
    assert.equal(takeoffsJson.success, true);

    const badMeetingRes = await fetch(`${API_BASE}/meetings`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-id": "1" },
      body: JSON.stringify({ title: "No Project Meeting", meetingDate: new Date().toISOString() }),
    });
    assert.equal(badMeetingRes.status, 400);

    // 24. File upload endpoint validates magic bytes and accepts valid >70KB PNG payload via /api/uploads
    const spoofedRes = await fetch(`${API_BASE}/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-id": "1" },
      body: JSON.stringify({
        filename: "spoofed.png",
        base64Data: `data:image/png;base64,${Buffer.from("<script>alert(1)</script>").toString("base64")}`,
        contentType: "image/png",
      }),
    });
    assert.equal(spoofedRes.status, 400);

    const payloadBuf = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(75 * 1024 - 8, 0x41)]);
    const upRes = await fetch(`${API_BASE}/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-id": "1" },
      body: JSON.stringify({
        filename: "test-large-probe.png",
        base64Data: `data:image/png;base64,${payloadBuf.toString("base64")}`,
        contentType: "image/png",
      }),
    });
    assert.equal(upRes.status, 201);
    const upJson = await upRes.json();
    assert.ok(String(upJson.url || "").startsWith("/api/uploads/"), "Expected /api/uploads/ path");
    const dlUrl = `${API_BASE.replace(/\/api$/, "")}${upJson.url}`;
    const dlRes = await fetch(dlUrl);
    assert.equal(dlRes.status, 200);
    const dlBuf = Buffer.from(await dlRes.arrayBuffer());
    assert.equal(dlBuf.length, payloadBuf.length);
  }
});
