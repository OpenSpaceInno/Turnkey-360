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

test("Multi-domain Cost-Head Variance (budgetItemId) & VO/MB Unified Approvals", async (t) => {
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

    // Verify workspace config exposes domain terminology cleanly
    const cfgRes = await apiJson("GET", "/workspace/config");
    assert.equal(cfgRes.status, 200, `workspace/config failed: ${cfgRes.text}`);
    assert.ok(cfgRes.json?.terminology?.dprLabel, "Expected domain terminology.dprLabel");

    const projRes = await apiJson("POST", "/projects", {
      name: "[DOMAIN-SPEC] Multi-Domain Cost Variance Test",
      clientName: "Domain Spec Client",
      location: "Chennai",
      type: "Commercial",
      contractValue: 1000000,
      approvedBudget: 600000,
      budget: 600000,
      status: "execution",
    });
    assert.equal(projRes.status, 201, `Create project failed: ${projRes.text}`);
    createdProjectId = projRes.json.id;

    // 1. Add a trade Cost Head row (BOQ / Budget line)
    const budgetRes = await apiJson("POST", `/projects/${createdProjectId}/budget`, {
      costCode: "JOINERY",
      description: "Modular Joinery & Millwork",
      budgeted: 100000,
    });
    assert.equal(budgetRes.status, 201, `Create budget item failed: ${budgetRes.text}`);
    const budgetItemId = budgetRes.json.id;

    // Verify safe /cost-heads endpoint returns ID/code/description without rupee amounts
    const costHeadsRes = await apiJson("GET", `/projects/${createdProjectId}/cost-heads`);
    assert.equal(costHeadsRes.status, 200, `cost-heads failed: ${costHeadsRes.text}`);
    const headRow = (costHeadsRes.json || []).find((c) => Number(c.id) === Number(budgetItemId));
    assert.ok(headRow, "Expected created cost head in GET /cost-heads");
    assert.equal(headRow.budgeted, undefined, "cost-heads must not leak budgeted amounts");

    // 2. Link MR -> Issued PO & Site Expense to this budgetItemId
    const mrRes = await apiJson("POST", "/material-requests", {
      projectId: createdProjectId,
      title: "[DOMAIN-SPEC] Marine Plywood 18mm",
      quantity: 40,
      unit: "Sheets",
      budgetItemId,
    });
    assert.equal(mrRes.status, 201, `Create MR failed: ${mrRes.text}`);

    const vendorRes = await apiJson("POST", "/vendors", {
      name: "[DOMAIN-SPEC] Timber & Boards Co",
      category: "Joinery",
    });
    assert.equal(vendorRes.status, 201);
    createdVendorId = vendorRes.json.id;

    const poRes = await apiJson("POST", "/purchase-orders", {
      projectId: createdProjectId,
      vendorId: createdVendorId,
      description: "[DOMAIN-SPEC] Plywood Lot",
      totalAmount: 45000,
      status: "issued",
      budgetItemId,
    });
    assert.equal(poRes.status, 201);

    const expRes = await apiJson("POST", "/expenses/quick-voucher", {
      projectId: createdProjectId,
      category: "consumables",
      description: "[DOMAIN-SPEC] Edge Banding Glue",
      amount: 15000,
      budgetItemId,
    });
    assert.equal(expRes.status, 201);
    const expApp = await apiJson("POST", `/expenses/${expRes.json.id}/approve`, {});
    assert.equal(expApp.status, 200);

    // Check Project Detail financialSummary.categoryBreakdown rolls up trade variance accurately
    const projDetailRes = await apiJson("GET", `/projects/${createdProjectId}`);
    assert.equal(projDetailRes.status, 200);
    const breakdown = projDetailRes.json?.financialSummary?.categoryBreakdown || [];
    const joinery = breakdown.find((b) => Number(b.id) === Number(budgetItemId));
    assert.ok(joinery, "Expected JOINERY row inside financialSummary.categoryBreakdown");
    assert.equal(joinery.budgeted, 100000);
    assert.equal(joinery.committed, 45000);
    assert.equal(joinery.actual, 15000);
    assert.equal(joinery.projectedSpend, 60000);
    assert.equal(joinery.variance, 40000);

    // 3. Variation Order + Measurement Book appear in /api/approvals/summary & can transition cleanly
    const voRes = await apiJson("POST", "/variation-orders", {
      projectId: createdProjectId,
      title: "[DOMAIN-SPEC] Acoustic Baffle Ceiling Add-on",
      daysExtension: 2,
      items: [{ description: "Baffle ceiling panels", quantity: 10, unit: "Nos", unitRate: 2500 }],
    });
    assert.equal(voRes.status, 201, `Create VO failed: ${voRes.text}`);
    const voId = voRes.json.id;
    const voSubmit = await apiJson("POST", `/variation-orders/${voId}/submit`, {});
    assert.equal(voSubmit.status, 200, `Submit VO failed: ${voSubmit.text}`);

    const mbRes = await apiJson("POST", "/measurement-books", {
      projectId: createdProjectId,
      title: "[DOMAIN-SPEC] Partition Framing MB-01",
      items: [{ description: "MS Framing", unit: "Sqm", quantity: 100, rate: 500 }],
    });
    assert.equal(mbRes.status, 201, `Create MB failed: ${mbRes.text}`);
    const mbId = mbRes.json.id;
    const mbSubmit = await apiJson("POST", `/measurement-books/${mbId}/submit`, {});
    assert.equal(mbSubmit.status, 200, `Submit MB failed: ${mbSubmit.text}`);

    const summaryRes = await apiJson("GET", "/approvals/summary");
    assert.equal(summaryRes.status, 200);
    assert.ok(
      (summaryRes.json?.variationOrders || []).some((v) => Number(v.id) === Number(voId)),
      "Submitted VO must appear in /api/approvals/summary",
    );
    assert.ok(
      (summaryRes.json?.measurementBooks || []).some((m) => Number(m.id) === Number(mbId)),
      "Submitted MB must appear in /api/approvals/summary",
    );

    const voPmApp = await apiJson("POST", `/variation-orders/${voId}/pm-approve`, {});
    assert.equal(voPmApp.status, 200);

    const mbVer = await apiJson("POST", `/measurement-books/${mbId}/verify`, {});
    assert.equal(mbVer.status, 200);
    const mbCert = await apiJson("POST", `/measurement-books/${mbId}/certify`, {});
    assert.equal(mbCert.status, 200);

    // 4. Branches endpoint parity, XSS escaping in DPR HTML report, invalid switch-role guard
    const brRes = await apiJson("GET", "/enterprise/branches");
    assert.equal(brRes.status, 200, `branches failed: ${brRes.text}`);
    assert.equal(brRes.json?.success, true);
    assert.ok(Array.isArray(brRes.json?.data));

    const xssPayload = "<script>window.__xss=1</script>";
    const dprXssRes = await apiJson("POST", "/dpr/submit", {
      projectId: createdProjectId,
      date: new Date().toISOString().split("T")[0],
      skilledLabour: 2,
      unSkilledLabour: 2,
      workExecuted: `Check ${xssPayload}`,
      hindrances: xssPayload,
      machinery: xssPayload,
    });
    assert.ok(dprXssRes.status === 200 || dprXssRes.status === 201);
    const dprXssId = dprXssRes.json?.recordId || dprXssRes.json?.id;
    const pdfHtmlRes = await fetch(`${API_BASE}/reports/dpr/${dprXssId}/pdf`, {
      headers: { "x-user-id": "1" },
    });
    assert.equal(pdfHtmlRes.status, 200);
    const pdfHtml = await pdfHtmlRes.text();
    assert.equal(pdfHtml.includes("<script>window.__xss=1</script>"), false, "PDF report must escape DB strings against XSS");

    const badRoleRes = await apiJson("POST", "/auth/switch-role", { role: "invalid role!!" }, "1");
    assert.equal(badRoleRes.status, 400);

    // 5. All 11 SaaS domain presets (including software_it, infrastructure, architecture) in Super Admin overview
    const saLogin = await apiJson("POST", "/super-admin/auth/login", {
      email: "superadmin@turnkey360.saas",
      password: process.env.SEED_SUPERADMIN_PASSWORD || "SuperAdmin@123",
    });
    if (saLogin.status === 200 && saLogin.json?.token) {
      const ovRes = await fetch(`${API_BASE}/super-admin/overview`, {
        headers: { Authorization: `Bearer ${saLogin.json.token}` },
      });
      assert.equal(ovRes.status, 200);
      const ovJson = await ovRes.json();
      const domainKeys = new Set((ovJson.domains || []).map((d) => d.domainKey));
      for (const expectedKey of [
        "construction", "interiors", "furniture", "furniture_manufacturing",
        "mep", "pmc_engineering", "renewable_epc", "retail_fixtures",
        "architecture", "infrastructure", "software_it",
      ]) {
        assert.ok(domainKeys.has(expectedKey), `Missing domain definition in super-admin overview: ${expectedKey}`);
      }
      const masterKeys = new Set((ovJson.masterSummaries || []).map((m) => m.domainKey));
      assert.ok(masterKeys.has("software_it") && masterKeys.has("infrastructure") && masterKeys.has("architecture"));
    }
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
