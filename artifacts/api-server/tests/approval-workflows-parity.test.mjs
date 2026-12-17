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

test("Cross-role DPR Register, Material Request, Expense Approve/Reject/Settle & PO Issue parity", async (t) => {
  const online = await checkServerReachable();
  if (!online) {
    if (REQUIRE_LIVE) {
      assert.fail(`Live API server at ${API_BASE} was unreachable`);
    }
    t.skip(`API server at ${API_BASE} is not running`);
    return;
  }

  let createdProjectId = null;
  let createdVendorId = null;

  try {
    await apiJson("POST", "/auth/switch-role", { role: "admin" }, "1");

    const projRes = await apiJson("POST", "/projects", {
      name: "[WF-PARITY] Turnkey Workflow Validation Site",
      clientName: "Parity Client",
      location: "Hyderabad",
      type: "Commercial",
      contractValue: 500000,
      approvedBudget: 350000,
      budget: 350000,
      status: "execution",
    });
    assert.equal(projRes.status, 201, `Create project failed: ${projRes.text}`);
    createdProjectId = projRes.json.id;

    // 1. DPR submit -> revision -> list -> approve -> visible in /api/dpr/list
    const dprSubmit = await apiJson("POST", "/dpr/submit", {
      projectId: createdProjectId,
      date: new Date().toISOString().split("T")[0],
      skilledLabour: 8,
      unSkilledLabour: 12,
      workExecuted: "Column shuttering and rebar binding completed at Grid A.",
      weather: "Sunny",
    });
    assert.ok(dprSubmit.status === 200 || dprSubmit.status === 201, `DPR submit failed: ${dprSubmit.text}`);
    const dprId = dprSubmit.json?.recordId || dprSubmit.json?.id;
    assert.ok(dprId, `Expected DPR id in response: ${dprSubmit.text}`);

    // super_admin role check on /api/approvals/summary & /api/dpr/list
    await apiJson("POST", "/auth/switch-role", { role: "super_admin" }, "1");
    const summaryRes = await apiJson("GET", "/approvals/summary", undefined, "1");
    assert.equal(summaryRes.status, 200, `approvals/summary failed: ${summaryRes.text}`);
    assert.ok(
      Array.isArray(summaryRes.json?.dprs) && summaryRes.json.dprs.some((d) => Number(d.id) === Number(dprId)),
      "super_admin must see submitted DPR in /api/approvals/summary",
    );

    const listSubmittedRes = await apiJson(
      "GET",
      `/dpr/list?projectId=${createdProjectId}&status=submitted`,
      undefined,
      "1",
    );
    assert.equal(listSubmittedRes.status, 200, `/api/dpr/list failed: ${listSubmittedRes.text}`);
    assert.ok(
      Array.isArray(listSubmittedRes.json) && listSubmittedRes.json.some((d) => Number(d.id) === Number(dprId)),
      "Submitted DPR must appear in /api/dpr/list",
    );

    // Request revision -> notes visible in /api/dpr/list
    const revRes = await apiJson("POST", `/dpr/${dprId}/request-revision`, {
      notes: "Attach Grid A concrete pour cube test photo.",
    });
    assert.equal(revRes.status, 200, `Request revision failed: ${revRes.text}`);

    const listRevisionRes = await apiJson(
      "GET",
      `/dpr/list?projectId=${createdProjectId}&status=revision_requested`,
    );
    assert.equal(listRevisionRes.status, 200);
    const revEntry = (listRevisionRes.json || []).find((d) => Number(d.id) === Number(dprId));
    assert.ok(revEntry, "Revision-requested DPR must appear in /api/dpr/list?status=revision_requested");
    assert.equal(revEntry.revisionNotes, "Attach Grid A concrete pour cube test photo.");

    // Approve DPR -> still visible in /api/dpr/list?status=approved
    const appDprRes = await apiJson("POST", `/dpr/${dprId}/approve`, {});
    assert.equal(appDprRes.status, 200, `Approve DPR failed: ${appDprRes.text}`);

    const listApprovedRes = await apiJson("GET", `/dpr/list?projectId=${createdProjectId}&status=approved`);
    assert.equal(listApprovedRes.status, 200);
    assert.ok(
      Array.isArray(listApprovedRes.json) && listApprovedRes.json.some((d) => Number(d.id) === Number(dprId)),
      "Approved DPR must remain visible in /api/dpr/list?status=approved",
    );

    // 2. Site Expense Request -> Reject with reason, plus Approve -> Settle
    await apiJson("POST", "/auth/switch-role", { role: "admin" }, "1");
    const rejExpRes = await apiJson("POST", "/expenses", {
      projectId: createdProjectId,
      category: "transport",
      description: "[WF-PARITY] Spot Tempo Freight",
      amount: 1200,
      paymentMode: "reimbursement",
    });
    assert.equal(rejExpRes.status, 201, `Create expense 1 failed: ${rejExpRes.text}`);
    const rejExpId = rejExpRes.json.id;

    const rejectRes = await apiJson("POST", `/expenses/${rejExpId}/reject`, {
      rejectionReason: "Missing LR challan attachment.",
    });
    assert.equal(rejectRes.status, 200, `Reject expense failed: ${rejectRes.text}`);
    assert.equal(rejectRes.json?.status, "rejected");

    const stlExpRes = await apiJson("POST", "/expenses", {
      projectId: createdProjectId,
      category: "site_consumables",
      description: "[WF-PARITY] Binding Wire & Nails",
      amount: 2400,
      paymentMode: "petty_cash",
    });
    assert.equal(stlExpRes.status, 201, `Create expense 2 failed: ${stlExpRes.text}`);
    const stlExpId = stlExpRes.json.id;

    const appExpRes = await apiJson("POST", `/expenses/${stlExpId}/approve`, {});
    assert.equal(appExpRes.status, 200, `Approve expense failed: ${appExpRes.text}`);
    assert.equal(appExpRes.json?.status, "approved");

    const settleRes = await apiJson("POST", `/expenses/${stlExpId}/settle`, {
      settlementReference: "UTR-PARITY-991",
    });
    assert.equal(settleRes.status, 200, `Settle expense failed: ${settleRes.text}`);
    assert.equal(settleRes.json?.status, "settled");

    // 3. Material Request -> Approve -> Float RFQ
    const mrRes = await apiJson("POST", "/material-requests", {
      projectId: createdProjectId,
      title: "[WF-PARITY] TMT Steel 12mm",
      quantity: 5,
      unit: "MT",
      priority: "high",
    });
    assert.equal(mrRes.status, 201, `Create MR failed: ${mrRes.text}`);
    const mrId = mrRes.json.id;

    const mrAppRes = await apiJson("POST", `/material-requests/${mrId}/approve`, {});
    assert.equal(mrAppRes.status, 200, `Approve MR failed: ${mrAppRes.text}`);
    assert.equal(mrAppRes.json?.status, "approved");

    const rfqRes = await apiJson("POST", "/rfqs", {
      projectId: createdProjectId,
      materialRequestId: mrId,
      title: "RFQ: [WF-PARITY] TMT Steel 12mm",
    });
    assert.equal(rfqRes.status, 201, `Float RFQ failed: ${rfqRes.text}`);

    // 4. Draft PO -> /issue -> /acknowledge
    const vendorRes = await apiJson("POST", "/vendors", {
      name: "[WF-PARITY] Apex Steel Traders",
      category: "Steel & Structural",
    });
    assert.equal(vendorRes.status, 201, `Create vendor failed: ${vendorRes.text}`);
    createdVendorId = vendorRes.json.id;

    const poRes = await apiJson("POST", "/purchase-orders", {
      projectId: createdProjectId,
      vendorId: createdVendorId,
      description: "[WF-PARITY] Draft PO Issuance Test",
      totalAmount: 15000,
      status: "draft",
    });
    assert.equal(poRes.status, 201, `Create draft PO failed: ${poRes.text}`);
    const poId = poRes.json.id;
    assert.equal(poRes.json.status, "draft");

    const issueRes = await apiJson("POST", `/purchase-orders/${poId}/issue`, {});
    assert.equal(issueRes.status, 200, `Issue draft PO failed: ${issueRes.text}`);
    assert.equal(issueRes.json.status, "issued");

    const ackRes = await apiJson("POST", `/purchase-orders/${poId}/acknowledge`, {});
    assert.equal(ackRes.status, 200, `Acknowledge issued PO failed: ${ackRes.text}`);
    assert.equal(ackRes.json.status, "acknowledged");

    // 5. Subcontractor Measurement Book (submitted) + Variation Order appear in /api/approvals/summary
    const mbRes = await apiJson("POST", "/measurement-books", {
      projectId: createdProjectId,
      date: new Date().toISOString().split("T")[0],
      items: [{ description: "[WF-PARITY] Plastering Grid A", unit: "sqft", nos: 1, length: 20, breadth: 10, depth: 1, rate: 50 }],
    });
    assert.ok(mbRes.status === 200 || mbRes.status === 201, `Create MB failed: ${mbRes.text}`);
    const mbId = mbRes.json.id;
    assert.equal((await apiJson("POST", `/measurement-books/${mbId}/submit`, {})).status, 200);

    const voRes = await apiJson("POST", "/variation-orders", {
      projectId: createdProjectId,
      title: "[WF-PARITY] Extra Canopy Work",
      daysExtension: 3,
      items: [{ description: "Entrance soffit framing", quantity: 100, unit: "sqft", unitRate: 120 }],
    });
    assert.equal(voRes.status, 201, `Create VO failed: ${voRes.text}`);
    const voId = voRes.json.id;
    assert.equal((await apiJson("POST", `/variation-orders/${voId}/submit`, {})).status, 200);

    await apiJson("POST", "/auth/switch-role", { role: "super_admin" }, "1");
    const saSummaryRes = await apiJson("GET", "/approvals/summary", undefined, "1");
    assert.equal(saSummaryRes.status, 200);
    assert.ok(
      Array.isArray(saSummaryRes.json?.measurementBooks) && saSummaryRes.json.measurementBooks.some((m) => Number(m.id) === Number(mbId)),
      "Submitted MB must appear in /api/approvals/summary.measurementBooks",
    );
    assert.ok(
      Array.isArray(saSummaryRes.json?.variationOrders) && saSummaryRes.json.variationOrders.some((v) => Number(v.id) === Number(voId)),
      "Pending VO must appear in /api/approvals/summary.variationOrders",
    );
  } finally {
    await apiJson("POST", "/auth/switch-role", { role: "admin" }, "1").catch(() => {});
    if (createdProjectId) {
      await apiJson("DELETE", `/projects/${createdProjectId}?cascade=true`, undefined, "1").catch(() => {});
    }
    if (createdVendorId) {
      await apiJson("DELETE", `/vendors/${createdVendorId}`, undefined, "1").catch(() => {});
    }
  }
});
