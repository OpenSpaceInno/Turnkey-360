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

async function apiJson(method, path, body, userId = "1") {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "x-user-id": String(userId),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, ok: res.ok, json, text };
}

test("Graceful error handling, financial comparison (Value/Spend/Overheads), and cross-role review", async (t) => {
  const online = await checkServerReachable();
  if (!online) {
    if (REQUIRE_LIVE) {
      assert.fail(`Live API server at ${API_BASE} was unreachable`);
    }
    t.skip(`API server at ${API_BASE} is not running`);
    return;
  }

  let createdProjectId = null;

  try {
    // Ensure user 1 starts as admin
    await apiJson("POST", "/auth/switch-role", { role: "admin" }, "1");

    // 1. Friendly 400 validation errors without SQL or stack leaks
    for (const badPath of [
      "/projects/abc",
      "/material-requests?projectId=abc",
      "/tasks?projectId=abc",
      "/invoices?projectId=abc",
      "/workers/muster-roll?projectId=1&month=99",
    ]) {
      const badRes = await apiJson("GET", badPath);
      assert.equal(badRes.status, 400, `Expected 400 for ${badPath}, got ${badRes.status}: ${badRes.text}`);
      assert.ok(badRes.json?.error || badRes.json?.message, `Expected friendly error message on ${badPath}`);
      assert.equal(
        /\b(SELECT\s+.+\s+FROM|INSERT\s+INTO|DELETE\s+FROM|DROP\s+TABLE|ER_[A-Z_]+|errno|SQLSTATE)\b|at\s+Object\./.test(badRes.text),
        false,
        `Raw SQL/stack leak on ${badPath}: ${badRes.text}`,
      );
    }

    // Malformed JSON request payload -> clean 400 without stack trace
    const malformedRes = await fetch(`${API_BASE}/projects`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-id": "1" },
      body: "{ invalid json payload",
    });
    const malformedText = await malformedRes.text();
    assert.equal(malformedRes.status, 400);
    assert.equal(/SyntaxError|at JSON\.parse/i.test(malformedText), false, `Stack leak on malformed JSON: ${malformedText}`);

    // 2. Create project with explicit contractValue, approvedBudget, and custom overheadPercent
    const projRes = await apiJson("POST", "/projects", {
      name: "[FIN-TEST] Turnkey Tower Review",
      clientName: "Apex Client Corp",
      location: "Bengaluru",
      type: "Commercial",
      contractValue: 1000000,
      approvedBudget: 600000,
      budget: 600000,
      overheadPercent: 10,
      status: "execution",
    });
    assert.equal(projRes.status, 201, `Create project failed: ${projRes.text}`);
    createdProjectId = projRes.json.id;

    // 3. Add a task (cross-role operation) & an approved site expense pushing budget utilization
    const taskRes = await apiJson("POST", "/tasks", {
      projectId: createdProjectId,
      title: "[FIN-TEST] MEP Rough-in",
      status: "completed",
      progress: 100,
    });
    assert.equal(taskRes.status, 201, `Task create failed: ${taskRes.text}`);

    const mrRes = await apiJson("POST", "/material-requests", {
      projectId: createdProjectId,
      title: "[FIN-TEST] Copper Busbars",
      quantity: 20,
      unit: "Nos",
      priority: "high",
    });
    assert.equal(mrRes.status, 201, `MR create failed: ${mrRes.text}`);

    const expRes = await apiJson("POST", "/expenses", {
      projectId: createdProjectId,
      costCode: "SITE",
      category: "Site Consumables",
      description: "[FIN-TEST] High-load site expense exceeding budget",
      amount: 580000,
      status: "approved",
    });
    assert.equal(expRes.status, 201, `Expense create failed: ${expRes.text}`);

    // Approve/settle expense if created as submitted
    if (expRes.json.status !== "approved" && expRes.json.status !== "paid") {
      await apiJson("POST", `/expenses/${expRes.json.id}/approve`, {});
    }

    // 4. Verify GET /projects/:id, GET /projects/:id/financial-review, GET /projects, GET /dashboard/summary consistency
    const detailRes = await apiJson("GET", `/projects/${createdProjectId}`);
    assert.equal(detailRes.status, 200);
    const fin = detailRes.json.financialSummary;
    const rev = detailRes.json.operationalReview;
    assert.ok(fin, "Expected financialSummary on GET /projects/:id");
    assert.ok(rev, "Expected operationalReview on GET /projects/:id");

    // Cross-role operational counters reflect our task + MR
    assert.ok(rev.tasks.total >= 1 && rev.tasks.completed >= 1, "Expected completed task reflected in operationalReview");
    assert.ok(rev.procurement.pendingMrs >= 1, "Expected pending MR reflected in operationalReview");

    // Indirect overhead = 10% of actualDirectSpend (580,000 * 0.10 = 58,000) -> EAC 638,000 > 600,000 budget -> overrun alert!
    assert.equal(fin.overheadPercent, 10);
    assert.ok(fin.actualDirectSpend >= 580000, `Expected actualDirectSpend >= 580000, got ${fin.actualDirectSpend}`);
    assert.ok(fin.indirectOverheads >= 58000, `Expected indirectOverheads >= 58000, got ${fin.indirectOverheads}`);
    assert.ok(fin.totalProjectedCost > fin.approvedBudget, "Expected EAC to exceed budget with overheads");
    assert.equal(fin.healthStatus, "overrun");
    assert.ok(Array.isArray(fin.hikeUpAlerts) && fin.hikeUpAlerts.length > 0, "Expected hikeUpAlerts on overrun");

    const revEndpoint = await apiJson("GET", `/projects/${createdProjectId}/financial-review`);
    assert.equal(revEndpoint.status, 200);
    assert.equal(revEndpoint.json.financialSummary.totalProjectedCost, fin.totalProjectedCost);
    assert.equal(revEndpoint.json.operationalReview.tasks.completed, rev.tasks.completed);

    // Update overheadPercent to 15% and verify snapshot recalculates
    const patchRes = await apiJson("PATCH", `/projects/${createdProjectId}`, { overheadPercent: 15 });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.json.overheadPercent, 15);
    const updatedDetail = await apiJson("GET", `/projects/${createdProjectId}`);
    assert.equal(updatedDetail.status, 200);
    assert.equal(updatedDetail.json.financialSummary.overheadPercent, 15);
    assert.ok(
      updatedDetail.json.financialSummary.indirectOverheads > fin.indirectOverheads,
      "Expected indirectOverheads to increase when overheadPercent is raised to 15%",
    );

    // Dashboard summary includes projectComparisons matching our project
    const dashRes = await apiJson("GET", "/dashboard/summary");
    assert.equal(dashRes.status, 200);
    assert.ok(Array.isArray(dashRes.json?.financials?.projectComparisons), "Expected projectComparisons on dashboard summary");
    const dashProj = dashRes.json.financials.projectComparisons.find((p) => p.projectId === createdProjectId);
    assert.ok(dashProj, "Expected created project in dashboard projectComparisons");
    assert.equal(dashProj.overheadPercent, 15);

    // 5. Confidentiality check: viewer role cannot view internal financialSummary or /financial-review
    const usersRes = await apiJson("GET", "/users");
    const viewerUser = (usersRes.json || []).find((u) => u.activeRole === "viewer" && u.id !== 1);
    if (viewerUser) {
      await apiJson("PATCH", `/projects/${createdProjectId}`, { clientPmcId: viewerUser.id });
      const viewerDetail = await apiJson("GET", `/projects/${createdProjectId}`, undefined, String(viewerUser.id));
      assert.equal(viewerDetail.status, 200);
      assert.equal(viewerDetail.json.financialSummary, null, "Viewer must not receive internal financialSummary");

      const viewerFinRes = await apiJson("GET", `/projects/${createdProjectId}/financial-review`, undefined, String(viewerUser.id));
      assert.equal(viewerFinRes.status, 403, "Viewer must be denied direct /financial-review access");

      const viewerExpGet = await apiJson("GET", `/expenses?projectId=${createdProjectId}`, undefined, String(viewerUser.id));
      assert.equal(viewerExpGet.status, 403, "Viewer must be denied GET /expenses");

      const viewerExpPost = await apiJson(
        "POST",
        "/expenses/quick-voucher",
        { projectId: createdProjectId, amount: 500, category: "consumables", description: "Blocked" },
        String(viewerUser.id),
      );
      assert.equal(viewerExpPost.status, 403, "Viewer must be denied expense request submission");
    }

    // 6. Site personnel expense requests (engineer, supervisor, qa_engineer, storekeeper) + privacy isolation + withdraw + approve
    const fieldCandidates = ["engineer", "supervisor", "qa_engineer", "storekeeper"]
      .map((r) => (usersRes.json || []).find((u) => u.activeRole === r && u.id !== 1))
      .filter(Boolean);

    if (fieldCandidates.length > 0) {
      await apiJson("PATCH", `/projects/${createdProjectId}`, {
        siteEngineerId: (usersRes.json || []).find((u) => u.activeRole === "engineer")?.id,
        siteSupervisorId: (usersRes.json || []).find((u) => u.activeRole === "supervisor")?.id,
        qaEngineerId: (usersRes.json || []).find((u) => u.activeRole === "qa_engineer")?.id,
        storekeeperId: (usersRes.json || []).find((u) => u.activeRole === "storekeeper")?.id,
      });

      const subRes = (usersRes.json || []).find((u) => u.activeRole === "subcontractor");
      if (subRes) {
        const subPost = await apiJson(
          "POST",
          "/expenses/quick-voucher",
          { projectId: createdProjectId, amount: 250, category: "consumables", description: "Subcontractor blocked" },
          String(subRes.id),
        );
        assert.equal(subPost.status, 403, "Subcontractor must not submit internal site expense requests");
      }

      for (const fu of fieldCandidates) {
        const submitRes = await apiJson(
          "POST",
          "/expenses/quick-voucher",
          {
            projectId: createdProjectId,
            amount: 1200,
            category: "consumables",
            paymentMode: "advance_request",
            vendorOrShopName: "Site Hardware Depot",
            description: `[SITE-EXP] ${fu.activeRole} urgent site expense request`,
          },
          String(fu.id),
        );
        assert.equal(submitRes.status, 201, `Role ${fu.activeRole} should be able to raise expense request: ${submitRes.text}`);
        assert.equal(submitRes.json.paymentMode, "advance_request");
        assert.equal(submitRes.json.status, "submitted");

        // Privacy isolation: site role only sees their own expense requests (not admin's 580,000 expense!)
        const myListRes = await apiJson("GET", `/expenses?projectId=${createdProjectId}`, undefined, String(fu.id));
        assert.equal(myListRes.status, 200);
        assert.ok(Array.isArray(myListRes.json) && myListRes.json.length >= 1);
        assert.equal(
          myListRes.json.every((row) => Number(row.submittedById) === Number(fu.id)),
          true,
          `Role ${fu.activeRole} must only see their own submitted expense requests`,
        );

        // First candidate tests PM approval -> financial rollup; others test self-withdrawal
        if (fu === fieldCandidates[0]) {
          const approveRes = await apiJson("POST", `/expenses/${submitRes.json.id}/approve`, {}, "1");
          assert.equal(approveRes.status, 200);
          assert.equal(approveRes.json.status, "approved");

          // Withdrawing after approval must return 400
          const postApproveDel = await apiJson("DELETE", `/expenses/${submitRes.json.id}`, undefined, String(fu.id));
          assert.equal(postApproveDel.status, 400);
        } else {
          const delRes = await apiJson("DELETE", `/expenses/${submitRes.json.id}`, undefined, String(fu.id));
          assert.equal(delRes.status, 200);
          assert.equal(delRes.json.success, true);
        }
      }
    }
  } finally {
    await apiJson("POST", "/auth/switch-role", { role: "admin" }, "1");
    if (createdProjectId) {
      await apiJson("DELETE", `/projects/${createdProjectId}`);
    }
  }
});
