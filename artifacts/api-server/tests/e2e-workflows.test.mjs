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

test("End-to-End 7-Chain MySQL Workflow Suite (Lead -> Project -> Procurement -> Billing -> Field/Quality/Client -> Cascade Cleanup)", async (t) => {
  const online = await checkServerReachable();
  if (!online) {
    if (REQUIRE_LIVE) {
      assert.fail(`Live API server at ${API_BASE} was unreachable`);
    }
    t.skip(`API server at ${API_BASE} is not running (set KANAK_REQUIRE_LIVE=1 to enforce)`);
    return;
  }

  let createdLeadId = null;
  let createdProjectId = null;
  let createdTemplateId = null;
  let createdWorkerId = null;
  let createdEquipmentId = null;

  try {
    const usersRes = await apiJson("GET", "/users");
    assert.equal(usersRes.status, 200);
    const users = usersRes.json;
    const pmUser = users.find((u) => u.activeRole === "project_manager") || users[0];
    const engUser = users.find((u) => u.activeRole === "engineer") || users[0];
    const supUser = users.find((u) => u.activeRole === "supervisor") || users[0];
    const qaUser = users.find((u) => u.activeRole === "qa_engineer") || users[0];
    const viewerUser = users.find((u) => u.activeRole === "viewer") || users[0];

    const vendorsRes = await apiJson("GET", "/vendors");
    assert.equal(vendorsRes.status, 200);
    const vendor = Array.isArray(vendorsRes.json) ? vendorsRes.json[0] : vendorsRes.json?.vendors?.[0];
    assert.ok(vendor?.id, "Expected at least one vendor in MySQL");

    // ── CHAIN 1: CRM & Pre-Construction -> Project Conversion ─────────────────
    const leadRes = await apiJson("POST", "/leads", {
      customerName: "[E2E] Vikram Malhotra",
      company: "E2E Horizon Realty",
      contactEmail: "e2e.horizon@example.com",
      contactPhone: "+91 98200 11223",
      projectType: "Commercial Fit-out",
      location: "BKC, Mumbai",
      budgetEstimate: 1500000,
      leadSource: "Direct",
      expectedClosureDate: "2026-12-31",
    });
    assert.equal(leadRes.status, 201, `Lead create failed: ${leadRes.text}`);
    createdLeadId = leadRes.json.id;

    const actRes = await apiJson("POST", `/leads/${createdLeadId}/activities`, {
      activityType: "call",
      title: "[E2E] Discovery Call",
      description: "Initial requirement intake",
    });
    assert.equal(actRes.status, 201);

    const svRes = await apiJson("POST", `/leads/${createdLeadId}/site-visits`, {
      visitDate: "2026-12-04",
      siteAddress: "Plot 12, BKC",
      observations: "Flat slab confirmed",
    });
    assert.equal(svRes.status, 201);
    const svPatch = await apiJson("PATCH", `/site-visits/${svRes.json.id}`, { status: "completed" });
    assert.equal(svPatch.status, 200);

    const pngBuf = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(1016, 0x41)]);
    const drwUp = await apiJson("POST", "/upload", {
      filename: "e2e-floorplan.png",
      base64Data: `data:image/png;base64,${pngBuf.toString("base64")}`,
      contentType: "image/png",
    });
    assert.equal(drwUp.status, 201);

    const drwRes = await apiJson("POST", `/leads/${createdLeadId}/drawings`, {
      fileName: "e2e-floorplan.png",
      fileType: "PNG",
      fileSize: 1024,
      fileUrl: drwUp.json.url,
      version: 1,
    });
    assert.equal(drwRes.status, 201);
    const drwPatch = await apiJson("PATCH", `/drawings/${drwRes.json.id}`, {
      status: "approved",
      reviewerComments: "Approved for GFC",
    });
    assert.equal(drwPatch.status, 200);

    const boqRes = await apiJson("POST", `/leads/${createdLeadId}/boqs`, {});
    assert.equal(boqRes.status, 201);
    const boqItemRes = await apiJson("POST", `/boqs/${boqRes.json.id}/items`, {
      itemName: "Acoustic Ceiling Grid",
      category: "Finishes",
      quantity: 1000,
      unit: "sqft",
      unitPrice: 500,
      taxPercent: 18,
      marginPercent: 10,
    });
    assert.equal(boqItemRes.status, 201);
    const boqApprove = await apiJson("PATCH", `/boqs/${boqRes.json.id}`, { status: "approved" });
    assert.equal(boqApprove.status, 200);
    assert.equal(Number(boqApprove.json.subtotal), 500000);

    const negRes = await apiJson("POST", `/leads/${createdLeadId}/negotiations`, {
      revisedAmount: 1400000,
      discountPercent: 5,
      notes: "Round 1 offer",
    });
    assert.equal(negRes.status, 201);
    const negApprove = await apiJson("PATCH", `/negotiations/${negRes.json.id}`, { status: "approved" });
    assert.equal(negApprove.status, 200);

    const convRes = await apiJson("POST", `/leads/${createdLeadId}/convert`, {
      projectName: "[E2E] Horizon Tower Execution",
      contractValue: "1400000",
      approvedBudget: "1100000",
      projectManagerId: pmUser.id,
      siteEngineerId: engUser.id,
      siteSupervisorId: supUser.id,
      qaEngineerId: qaUser.id,
      clientPmcId: viewerUser.id,
    });
    assert.equal(convRes.status, 201, `Lead convert failed: ${convRes.text}`);
    createdProjectId = convRes.json.id;
    assert.ok(createdProjectId > 0);

    const convertedProjRes = await apiJson("GET", `/projects/${createdProjectId}`);
    assert.equal(convertedProjRes.status, 200);
    assert.ok(convertedProjRes.json.tasks.length >= 5, "Expected lifecycle tasks created on convert");
    assert.ok(convertedProjRes.json.budgetItems.length >= 1, "Expected cost budget items created on convert");
    assert.ok(Array.isArray(convertedProjRes.json.raBills), "Expected raBills array on project detail");

    // ── CHAIN 2: Tasks, Templates, Meetings, Documents & Communications ───────
    const tplRes = await apiJson("POST", "/task-templates", {
      name: "[E2E] Fitout Template",
      projectType: "Commercial",
      isDefault: false,
    });
    assert.equal(tplRes.status, 201);
    createdTemplateId = tplRes.json.id;

    const tplItemRes = await apiJson("POST", `/task-templates/${createdTemplateId}/items`, {
      title: "[E2E] MEP First Fix",
      phase: "Execution",
      priority: "high",
      estimatedDays: 5,
    });
    assert.equal(tplItemRes.status, 201);

    const tplApplyRes = await apiJson("POST", `/task-templates/${createdTemplateId}/apply`, {
      projectId: createdProjectId,
      startDate: "2026-12-04",
    });
    assert.equal(tplApplyRes.status, 200);
    assert.equal(tplApplyRes.json.tasksCreated, 1);

    const tasksListRes = await apiJson("GET", `/tasks?projectId=${createdProjectId}`);
    assert.equal(tasksListRes.status, 200);
    const firstTask = tasksListRes.json[0];
    const taskPatchRes = await apiJson("PATCH", `/tasks/${firstTask.id}`, {
      status: "completed",
      progress: 100,
    });
    assert.equal(taskPatchRes.status, 200);
    assert.equal(taskPatchRes.json.progress, 100);

    const meetRes = await apiJson("POST", "/meetings", {
      projectId: createdProjectId,
      title: "[E2E] Kickoff Sync",
      meetingDate: new Date().toISOString(),
      duration: 45,
      location: "Site Office",
    });
    assert.equal(meetRes.status, 201);
    const meetPatch = await apiJson("PATCH", `/meetings/${meetRes.json.id}`, {
      minutes: "1. Approved E2E schedule.",
    });
    assert.equal(meetPatch.status, 200);

    const docRes = await apiJson("POST", "/documents", {
      projectId: createdProjectId,
      fileName: "e2e-floorplan.png",
      fileType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      fileSize: 1024,
      fileUrl: drwUp.json.url,
      category: "drawing",
      status: "active",
    });
    assert.equal(docRes.status, 201, `Long MIME type or document create failed: ${docRes.text}`);

    const commRes = await apiJson("POST", "/communications", {
      projectId: createdProjectId,
      communicationType: "note",
      subject: "[E2E] Mobilization Note",
      content: "Team mobilized on site.",
    });
    assert.equal(commRes.status, 201);

    // ── CHAIN 3: Procurement Lifecycle (Transfer + RFQ/PO/GRN/Consume) ────────
    // Path A: Warehouse Transfer
    const mrTransferRes = await apiJson("POST", "/material-requests", {
      projectId: createdProjectId,
      title: "[E2E] Transfer Conduit Lot",
      quantity: 50,
      unit: "Nos",
      priority: "medium",
    });
    assert.equal(mrTransferRes.status, 201);
    assert.equal((await apiJson("POST", `/material-requests/${mrTransferRes.json.id}/approve`, {})).status, 200);

    const trCreate = await apiJson("POST", `/material-requests/${mrTransferRes.json.id}/transfer`, { quantity: 50 });
    assert.equal(trCreate.status, 201);
    assert.equal((await apiJson("POST", `/stock-transfers/${trCreate.json.id}/dispatch`, {})).status, 200);
    const trRecv = await apiJson("POST", `/stock-transfers/${trCreate.json.id}/receive`, {});
    assert.equal(trRecv.status, 200);
    assert.equal(trRecv.json.status, "received");

    // Path B: MR -> RFQ -> Quote -> PO -> Track -> Receive -> GRN Inspect -> Consume
    const mrPoRes = await apiJson("POST", "/material-requests", {
      projectId: createdProjectId,
      title: "[E2E] Modular Tile Batch",
      quantity: 100,
      unit: "Sqm",
      priority: "high",
    });
    assert.equal(mrPoRes.status, 201);
    assert.equal((await apiJson("POST", `/material-requests/${mrPoRes.json.id}/approve`, {})).status, 200);

    const rfqRes = await apiJson("POST", "/rfqs", {
      projectId: createdProjectId,
      materialRequestId: mrPoRes.json.id,
      title: "RFQ for Modular Tile Batch",
      deadlineDate: "2026-12-20",
    });
    assert.equal(rfqRes.status, 201);
    assert.equal((await apiJson("POST", `/rfqs/${rfqRes.json.id}/send`, { invitedVendorIds: [vendor.id] })).status, 200);

    const quoteRes = await apiJson("POST", `/rfqs/${rfqRes.json.id}/quotations`, {
      vendorId: vendor.id,
      amount: 100000,
      unitPrice: 1000,
      deliveryDays: 5,
    });
    assert.equal(quoteRes.status, 201);

    const poConv = await apiJson("POST", `/rfqs/${rfqRes.json.id}/convert-to-po`, { quotationId: quoteRes.json.id });
    assert.equal(poConv.status, 201, `RFQ->PO failed: ${poConv.text}`);
    const poId = poConv.json.id;

    assert.equal((await apiJson("POST", `/purchase-orders/${poId}/acknowledge`, {})).status, 200);
    assert.equal((await apiJson("POST", `/purchase-orders/${poId}/track`, { trackingNumber: "LR-E2E-1" })).status, 200);
    assert.equal((await apiJson("POST", `/purchase-orders/${poId}/receive`, {})).status, 200);

    const grnRes = await apiJson("POST", `/purchase-orders/${poId}/inspect`, {
      passed: true,
      quantityReceived: 100,
      notes: "E2E GRN Passed",
    });
    assert.equal(grnRes.status, 200);
    assert.ok(grnRes.json.grnNumber, "Expected generated GRN number");

    const matsAfterGrn = await apiJson("GET", `/field/store-overview?projectId=${createdProjectId}`);
    assert.equal(matsAfterGrn.status, 200);
    const stockedMat = matsAfterGrn.json.materials.find((m) => m.projectId === createdProjectId && m.name.includes("Modular Tile Batch"));
    assert.ok(stockedMat && stockedMat.quantityOnHand >= 100, "Expected site inventory credited from GRN");

    const consumeRes = await apiJson("POST", `/materials/${stockedMat.id}/consume`, { quantity: 25 });
    assert.equal(consumeRes.status, 200);
    assert.equal(Number(consumeRes.json.quantityOnHand), Number(stockedMat.quantityOnHand) - 25);

    // Path C: Standalone Draft PO -> Issue
    const draftPo = await apiJson("POST", "/purchase-orders", {
      projectId: createdProjectId,
      vendorId: vendor.id,
      description: "[E2E] Direct Draft PO",
      totalAmount: 10000,
    });
    assert.equal(draftPo.status, 201);
    const issuedDraftPo = await apiJson("POST", `/purchase-orders/${draftPo.json.id}/issue`, {});
    assert.equal(issuedDraftPo.status, 200);
    assert.equal(issuedDraftPo.json.status, "issued");

    // ── CHAIN 4: Accounts Payable 3-Way Match + Petty Cash Expenses ───────────
    const viCreate = await apiJson("POST", "/vendor-invoices", {
      projectId: createdProjectId,
      vendorId: vendor.id,
      purchaseOrderId: poId,
      amount: 100000,
      taxAmount: 18000,
    });
    assert.equal(viCreate.status, 201);
    assert.equal(viCreate.json.status, "matched");

    const viApprove = await apiJson("POST", `/vendor-invoices/${viCreate.json.id}/approve`, {});
    assert.equal(viApprove.status, 200);
    const viSchedule = await apiJson("POST", `/vendor-invoices/${viCreate.json.id}/schedule-payment`, {
      scheduledPaymentDate: "",
    });
    assert.equal(viSchedule.status, 200);
    const viPaid = await apiJson("POST", `/vendor-invoices/${viCreate.json.id}/process-payment`, {
      paidAmount: 100000,
      paymentMode: "neft",
    });
    assert.equal(viPaid.status, 200);
    assert.equal(viPaid.json.status, "paid");

    // Check budget actual incremented & committed released
    const projAfterAp = await apiJson("GET", `/projects/${createdProjectId}`);
    const totalActualAfterAp = projAfterAp.json.budgetItems.reduce((s, b) => s + Number(b.actual || 0), 0);
    const totalCommittedAfterAp = projAfterAp.json.budgetItems.reduce((s, b) => s + Number(b.committed || 0), 0);
    assert.ok(totalActualAfterAp >= 100000, `Expected budget actual >= 100000, got ${totalActualAfterAp}`);
    assert.equal(totalCommittedAfterAp, 0, "Expected PO committed released back to 0 upon AP payment");

    // Expense submit -> approve -> settle
    const expCreate = await apiJson("POST", "/expenses", {
      projectId: createdProjectId,
      description: "[E2E] Site Hardware Cash",
      category: "materials",
      amount: 5000,
    });
    assert.equal(expCreate.status, 201);
    assert.equal((await apiJson("POST", `/expenses/${expCreate.json.id}/approve`, {})).status, 200);
    const expSettle = await apiJson("POST", `/expenses/${expCreate.json.id}/settle`, {
      settlementReference: "CASH-E2E-1",
    });
    assert.equal(expSettle.status, 200);
    assert.equal(expSettle.json.status, "settled");

    // ── CHAIN 5: MB -> RA Bill -> IPC -> Invoice -> Client Payment Advice ────
    const mbRes = await apiJson("POST", "/measurement-books", {
      projectId: createdProjectId,
      date: "2026-12-04",
      items: [{ description: "[E2E] Glass Partition", nos: 1, length: 50, breadth: 2, depth: 1, unit: "Sqm", rate: 2000 }],
    });
    assert.equal(mbRes.status, 201);
    assert.equal((await apiJson("POST", `/measurement-books/${mbRes.json.id}/submit`, {})).status, 200);
    assert.equal((await apiJson("POST", `/measurement-books/${mbRes.json.id}/verify`, {})).status, 200);
    const mbConv = await apiJson("POST", `/measurement-books/${mbRes.json.id}/convert-to-ra-bill`, {
      grossAmount: 200000,
      milestone: "[E2E] Partition Milestone",
    });
    assert.equal(mbConv.status, 201);
    const raBillObj = mbConv.json.raBill || mbConv.json;
    const raBillId = raBillObj.id;

    if (raBillObj.status !== "submitted") {
      assert.equal((await apiJson("POST", `/ra-bills/${raBillId}/submit`, {})).status, 200);
    }
    assert.equal((await apiJson("POST", `/ra-bills/${raBillId}/approve`, {})).status, 200);

    const ipcRes = await apiJson("GET", `/commercial-billing/ipc/${raBillId}`);
    assert.equal(ipcRes.status, 200);
    assert.equal(ipcRes.json.billId, raBillId);

    const invGen = await apiJson("POST", `/ra-bills/${raBillId}/generate-invoice`, {});
    assert.equal(invGen.status, 201);
    const invoiceId = invGen.json.id;

    // Duplicate invoice generation blocked
    assert.equal((await apiJson("POST", `/ra-bills/${raBillId}/generate-invoice`, {})).status, 400);
    assert.equal((await apiJson("POST", `/invoices/${invoiceId}/send`, {})).status, 200);

    // Client payment advice settles BOTH invoice and RA bill
    const payAdvice = await apiJson("POST", "/client-portal/payment-advice", {
      projectId: createdProjectId,
      invoiceId,
      raBillId,
      paidAmount: 200000,
      paymentReference: "UTR-E2E-CLIENT-1",
      remarks: "Cleared in full",
    });
    assert.equal(payAdvice.status, 200);

    const invListAfter = await apiJson("GET", `/invoices?projectId=${createdProjectId}`);
    const paidInv = invListAfter.json.find((x) => x.id === invoiceId);
    assert.equal(paidInv?.status, "paid");

    // Work Order + Retention Release
    const woRes = await apiJson("POST", "/commercial-billing/work-orders", {
      projectId: createdProjectId,
      vendorId: vendor.id,
      trade: "HVAC",
      title: "[E2E] Ducting Package",
      items: [{ itemCode: "D-1", description: "GI Duct", quantity: 100, unit: "sqft", unitRate: 400 }],
    });
    assert.equal(woRes.status, 201);
    assert.equal((await apiJson("PATCH", `/commercial-billing/work-orders/${woRes.json.id}/status`, { status: "issued" })).status, 200);
    assert.equal((await apiJson("PATCH", `/commercial-billing/work-orders/${woRes.json.id}/status`, { status: "accepted" })).status, 200);
    assert.equal((await apiJson("PATCH", `/commercial-billing/work-orders/${woRes.json.id}/status`, { status: "completed" })).status, 200);

    const retList = await apiJson("GET", `/commercial-billing/retention?projectId=${createdProjectId}`);
    assert.equal(retList.status, 200);
    if (retList.json.records?.length > 0) {
      const retId = retList.json.records[0].id;
      const relRes = await apiJson("POST", `/commercial-billing/retention/${retId}/release`, {
        releasedAmount: Number(retList.json.records[0].retentionAmount),
        releaseReference: "RET-E2E-1",
      });
      assert.equal(relRes.status, 200);
    }

    // ── CHAIN 6: Field Ops, Quality & Safety, Workers/Equipment, Client Portal, Enterprise, Compliance ──
    const dprRes = await apiJson("POST", "/dpr/submit", {
      projectId: createdProjectId,
      date: new Date().toISOString().slice(0, 10),
      weather: "Sunny",
      skilledLabour: 5,
      unSkilledLabour: 8,
      workExecuted: "[E2E] Glass framing and ceiling runners",
      photos: [{ url: drwUp.json.url, caption: "Progress" }],
      status: "submitted",
    });
    assert.equal(dprRes.status, 201);
    const dprId = dprRes.json.recordId || dprRes.json.id;
    assert.ok(dprId > 0, `Expected DPR recordId: ${dprRes.text}`);
    assert.equal((await apiJson("POST", `/dpr/${dprId}/approve`, {})).status, 200);

    // Store issue on both site material AND global warehouse material (projectId: null)
    const issueSite = await apiJson("POST", "/field/store-issue", {
      projectId: createdProjectId,
      materialId: stockedMat.id,
      quantity: 5,
      issuedTo: "Tile Gang",
    });
    assert.equal(issueSite.status, 200);
    assert.ok(issueSite.json.issueNumber);

    const subConClaim = await apiJson("POST", "/field/subcontractor-measurement", {
      projectId: createdProjectId,
      workItem: "[E2E] Plaster Patch",
      quantity: 20,
      unit: "Sqm",
      location: "Level 2",
    });
    assert.equal(subConClaim.status, 200);

    const punchRes = await apiJson("POST", "/punch-list-items", {
      projectId: createdProjectId,
      title: "[E2E] Plaster Undulation",
      description: `Fix before painting\n\n[PHOTO_1: ${drwUp.json.url}]`,
      category: "finishing",
      priority: "high",
    });
    assert.equal(punchRes.status, 201);
    assert.equal((await apiJson("PATCH", `/punch-list-items/${punchRes.json.id}`, { status: "resolved" })).status, 200);

    const chkRes = await apiJson("POST", "/quality/checklists", {
      projectId: createdProjectId,
      trade: "Finishes",
      title: "[E2E] Ceiling Alignment ITP",
      stage: "execution",
      isHoldPoint: false,
      checkItems: [{ item: "Laser level check", pass: true }],
    });
    assert.equal(chkRes.status, 201);
    assert.equal((await apiJson("PATCH", `/quality/checklists/${chkRes.json.id}/inspect`, { status: "passed" })).status, 200);

    // NCR rectified -> closed workflow (formerly broken!)
    const ncrRes = await apiJson("POST", "/quality/ncr", {
      projectId: createdProjectId,
      title: "[E2E] Conduit Cover Depth",
      trade: "Electrical",
      severity: "minor",
    });
    assert.equal(ncrRes.status, 201);
    const ncrRect = await apiJson("PATCH", `/quality/ncr/${ncrRes.json.id}`, {
      status: "rectified",
      correctiveAction: "Re-chased to 25mm depth",
    });
    assert.equal(ncrRect.status, 200, `NCR rectify failed: ${ncrRect.text}`);
    assert.equal((await apiJson("PATCH", `/quality/ncr/${ncrRes.json.id}`, { status: "closed" })).status, 200);

    const tbtRes = await apiJson("POST", "/quality/safety-briefings", {
      projectId: createdProjectId,
      topic: "[E2E] Ladder & Harness Check",
      attendeeCount: 12,
    });
    assert.equal(tbtRes.status, 201);

    const workerRes = await apiJson("POST", "/workers", {
      name: "[E2E] Ramesh Carpenter",
      trade: "Carpentry",
      dailyWageRate: 850,
    });
    assert.equal(workerRes.status, 201);
    createdWorkerId = workerRes.json.id;
    assert.equal(
      (await apiJson("PATCH", `/workers/${createdWorkerId}`, { ...workerRes.json, updatedAt: new Date().toISOString(), status: "active" })).status,
      200
    );
    assert.equal(
      (
        await apiJson("POST", "/workers/attendance/bulk", {
          projectId: createdProjectId,
          date: new Date().toISOString().slice(0, 10),
          records: [{ workerId: createdWorkerId, status: "present", overtimeHours: 1 }],
        })
      ).status,
      200
    );

    const eqRes = await apiJson("POST", "/equipment", {
      name: "[E2E] Hilti Breaker",
      category: "tools",
      ownershipType: "hired",
      rateType: "daily",
      rate: 1200,
      projectId: createdProjectId,
    });
    assert.equal(eqRes.status, 201);
    createdEquipmentId = eqRes.json.id;
    assert.equal((await apiJson("POST", `/equipment/${createdEquipmentId}/logs`, { projectId: createdProjectId, hoursOperated: 6 })).status, 201);

    // Variation Order + Client Portal VO/Material/Handover/RFI/DLP
    const voRes = await apiJson("POST", "/variation-orders", {
      projectId: createdProjectId,
      title: "[E2E] Acoustic Wall Panel",
      daysExtension: 5,
      items: [{ description: "Wall Panel", quantity: 100, unit: "sqft", unitRate: 500 }],
    });
    assert.equal(voRes.status, 201);
    assert.equal((await apiJson("POST", `/variation-orders/${voRes.json.id}/submit`, {})).status, 200);
    assert.equal((await apiJson("POST", `/variation-orders/${voRes.json.id}/pm-approve`, {})).status, 200);
    assert.equal((await apiJson("PATCH", `/client-portal/variations/${voRes.json.id}/action`, { action: "client_approve" })).status, 200);

    const cMat = await apiJson("POST", "/client-portal/materials", {
      projectId: createdProjectId,
      category: "flooring",
      itemDescription: "Italian Marble",
      brandSpecification: "Classic White",
    });
    assert.equal(cMat.status, 201);
    assert.equal((await apiJson("PATCH", `/client-portal/materials/${cMat.json.id}/action`, { action: "approved" })).status, 200);

    const dlpRes = await apiJson("POST", "/client-portal/dlp-defects", {
      projectId: createdProjectId,
      title: "[E2E] Touchup Paint",
      location: "Reception",
      description: "Minor scuff",
    });
    assert.equal(dlpRes.status, 201);
    assert.equal((await apiJson("PATCH", `/client-portal/dlp-defects/${dlpRes.json.id}/action`, { action: "rectify", rectificationNotes: "Repainted" })).status, 200);

    const cpmRes = await apiJson("POST", `/enterprise/projects/${createdProjectId}/cpm-schedule`, {
      wbsCode: "E2E-1",
      name: "[E2E] Partition Framing",
      trade: "Civil",
      durationDays: 10,
      plannedStart: "2026-12-05",
      plannedFinish: "2026-12-15",
    });
    assert.equal(cpmRes.status, 201);
    assert.equal(
      (await apiJson("PATCH", `/enterprise/projects/${createdProjectId}/cpm-schedule/${cpmRes.json.data.id}`, { progressPercent: 50, actualStart: "" })).status,
      200
    );

    const takeoffRes = await apiJson("POST", "/enterprise/boq-takeoff/generate", {
      projectId: createdProjectId,
      title: "[E2E] Office Estimate",
      carpetAreaSqft: 2000,
      promptText: "Executive glass cabins and acoustic ceiling",
    });
    assert.equal(takeoffRes.status, 201);

    // Compliance, Tally XML & PDF outputs
    assert.equal((await apiJson("GET", "/compliance/gstr1-json")).status, 200);
    assert.equal((await apiJson("GET", `/exports/tally-xml?type=invoices&projectId=${createdProjectId}`)).status, 200);
    assert.equal((await apiJson("GET", `/exports/tally-xml?type=bills&projectId=${createdProjectId}`)).status, 200);

    const raPdf = await fetch(`${API_BASE}/reports/ra-bills/${raBillId}/pdf`, { headers: { "x-user-id": "1" } });
    assert.equal(raPdf.status, 200);
    assert.ok((await raPdf.text()).includes("CPWD FORM 26"));
  } finally {
    // ── CHAIN 7: Transactional Cleanup & Cascade Verification ────────────────
    if (createdProjectId) {
      const delProj = await apiJson("DELETE", `/projects/${createdProjectId}`);
      assert.equal(delProj.status, 204, `Project cascade delete failed: ${delProj.text}`);
      const verifyGone = await apiJson("GET", `/projects/${createdProjectId}`);
      assert.equal(verifyGone.status, 404);
    }
    if (createdLeadId) {
      const delLead = await apiJson("DELETE", `/leads/${createdLeadId}`);
      assert.equal(delLead.status, 204, `Lead cascade delete failed: ${delLead.text}`);
      const verifyLeadGone = await apiJson("GET", `/leads/${createdLeadId}`);
      assert.equal(verifyLeadGone.status, 404);
    }
    if (createdTemplateId) {
      const delTpl = await apiJson("DELETE", `/task-templates/${createdTemplateId}`);
      assert.equal(delTpl.status, 204);
    }
    if (createdEquipmentId) {
      await apiJson("DELETE", `/equipment/${createdEquipmentId}`).catch(() => {});
    }
    if (createdWorkerId) {
      await apiJson("PATCH", `/workers/${createdWorkerId}`, { status: "inactive" }).catch(() => {});
    }
  }
});
