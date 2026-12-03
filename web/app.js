(function () {
  "use strict";

  const TOKEN_KEY = "mediflow_session_token";

  const state = {
    token: localStorage.getItem(TOKEN_KEY) || null,
    snapshot: null,
    activeTab: "ward",
    orderFilter: "ALL",
    selectedRobotOrderId: null,
    latestOtpOrderId: null,
    latestPlacedOrder: null,
  };

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(message, kind = "ok") {
    const region = document.getElementById("toast-container");
    const el = document.createElement("div");
    el.className = `toast ${kind}`;
    el.textContent = message;
    region.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3600);
  }

  let backendMode = null;

  async function ensureBackendMode() {
    if (backendMode !== null) return backendMode;
    try {
      const resp = await fetch("./api/health", { cache: "no-store" });
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.status === "ok") {
          backendMode = "server";
          return backendMode;
        }
      }
    } catch (_) {}
    backendMode = window.MediFlowStaticEngine ? "static" : "server";
    return backendMode;
  }

  async function api(path, options = {}) {
    const mode = await ensureBackendMode();
    if (mode === "static" && window.MediFlowStaticEngine) {
      let bodyObj = {};
      if (options.body) {
        try {
          bodyObj = JSON.parse(options.body);
        } catch (_) {
          bodyObj = {};
        }
      }
      try {
        return await window.MediFlowStaticEngine.request(path, options.method || "GET", bodyObj, state.token);
      } catch (err) {
        if (err && err.status === 401 && path !== "/api/auth/login") {
          clearSession();
        }
        throw err;
      }
    }

    const headers = Object.assign({ "Content-Type": "application/json" }, options.headers || {});
    if (state.token) {
      headers["Authorization"] = `Bearer ${state.token}`;
    }
    const resp = await fetch(path, Object.assign({}, options, { headers }));
    let data = {};
    try {
      data = await resp.json();
    } catch (_) {
      data = {};
    }
    if (resp.status === 401 && path !== "/api/auth/login") {
      clearSession(data.error || "Session expired. Please sign in again.");
      throw new Error(data.error || "Session expired. Please sign in again.");
    }
    if (!resp.ok) {
      throw new Error(data.error || `Request failed (${resp.status})`);
    }
    return data;
  }

  function clearSession(reason = "") {
    state.token = null;
    state.snapshot = null;
    state.selectedRobotOrderId = null;
    state.latestOtpOrderId = null;
    state.latestPlacedOrder = null;
    localStorage.removeItem(TOKEN_KEY);
    const loginErr = document.getElementById("login-error");
    if (reason) {
      loginErr.textContent = reason;
      loginErr.classList.remove("hidden");
    } else {
      loginErr.classList.add("hidden");
    }
    renderAuthGate();
  }

  function setActiveTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tabName);
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `tab-${tabName}`);
    });
  }

  // ------------------------------------------------------------------
  // Auth & Boot
  // ------------------------------------------------------------------

  function renderAuthGate() {
    const loginView = document.getElementById("login-view");
    const workspaceView = document.getElementById("workspace-view");
    if (state.snapshot && state.token) {
      loginView.classList.add("hidden");
      workspaceView.classList.remove("hidden");
    } else {
      loginView.classList.remove("hidden");
      workspaceView.classList.add("hidden");
    }
  }

  async function loadInitialState() {
    if (!state.token) {
      renderAuthGate();
      return;
    }
    try {
      const snap = await api("/api/state", { method: "GET" });
      state.snapshot = snap;
      pickDefaultTabForRole(snap.user.role);
      renderAll();
      renderAuthGate();
    } catch (_) {
      clearSession();
    }
  }

  function pickDefaultTabForRole(role) {
    if (role === "PHARMACIST") {
      setActiveTab("pharmacy");
    } else if (role === "ADMIN") {
      setActiveTab("admin");
    } else {
      setActiveTab("ward");
    }
  }

  async function handleLogin(userId, password) {
    const errBox = document.getElementById("login-error");
    errBox.classList.add("hidden");
    try {
      const res = await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ user_id: userId, password }),
      });
      state.token = res.token;
      localStorage.setItem(TOKEN_KEY, res.token);
      const snap = await api("/api/state", { method: "GET" });
      state.snapshot = snap;
      pickDefaultTabForRole(snap.user.role);
      renderAll();
      renderAuthGate();
      showToast(`Signed in as ${snap.user.name}`);
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove("hidden");
    }
  }

  // ------------------------------------------------------------------
  // Rendering
  // ------------------------------------------------------------------

  function renderAll() {
    const snap = state.snapshot;
    if (!snap) return;

    // Header
    document.getElementById("current-user-name").textContent = `${snap.user.name} (${snap.user.user_id})`;
    document.getElementById("current-user-role").textContent =
      snap.user.role === "STAFF" && snap.user.staff_type
        ? `${snap.user.role} · ${snap.user.staff_type}`
        : snap.user.role;
    const pinBadge = document.getElementById("current-user-pin");
    if (snap.user.personal_pin) {
      pinBadge.textContent = `Your PIN: ${snap.user.personal_pin}`;
      pinBadge.classList.remove("hidden");
    } else {
      pinBadge.classList.add("hidden");
    }
    const modeBadge = document.getElementById("workflow-mode-badge");
    modeBadge.textContent = snap.settings.skip_robot_transit
      ? "Direct OTP Mode (Transit Skipped)"
      : "Pharmacy Load + OTP Mode";

    // Counts on tabs
    const activeOtpOrders = snap.orders.filter((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED");
    const readyBadge = document.getElementById("ready-otp-count");
    if (activeOtpOrders.length > 0) {
      readyBadge.textContent = String(activeOtpOrders.length);
      readyBadge.classList.remove("hidden");
    } else {
      readyBadge.classList.add("hidden");
    }

    const lowItems = snap.inventory.filter((it) => it.is_low_stock);
    const lowBadge = document.getElementById("low-stock-count");
    if (lowItems.length > 0) {
      lowBadge.textContent = String(lowItems.length);
      lowBadge.classList.remove("hidden");
    } else {
      lowBadge.classList.add("hidden");
    }

    renderWardTab(snap);
    renderRobotTab(snap);
    renderPharmacyTab(snap);
    renderAdminTab(snap);
  }

  function renderWardTab(snap) {
    // Staff selector for Admin / Pharmacist
    const staffWrap = document.getElementById("admin-staff-select-wrap");
    const staffSelect = document.getElementById("order-staff-id");
    const staffUsers = snap.users.filter((u) => u.role === "STAFF");
    if (snap.user.role === "ADMIN" || snap.user.role === "PHARMACIST") {
      staffWrap.classList.remove("hidden");
      const prev = staffSelect.value;
      staffSelect.innerHTML = staffUsers
        .map((u) => `<option value="${esc(u.user_id)}">${esc(u.name)} (${esc(u.user_id)} · ${esc(u.staff_type || "NURSE")} · ${esc(u.ward_number || "")})</option>`)
        .join("");
      if (prev && staffUsers.some((u) => u.user_id === prev)) {
        staffSelect.value = prev;
      }
    } else {
      staffWrap.classList.add("hidden");
    }

    // Medicine selector
    const medSelect = document.getElementById("order-medicine");
    const prevMed = medSelect.value;
    medSelect.innerHTML = snap.inventory
      .map((it) => {
        const stockTag = it.available_quantity === 0 ? "OUT OF STOCK" : it.is_low_stock ? "LOW STOCK" : "In stock";
        const authTag = it.doctor_only ? " · DOCTOR ONLY" : "";
        return `<option value="${esc(it.medicine_id)}">${esc(it.name)} — ${it.available_quantity} avail [${stockTag}${authTag}]</option>`;
      })
      .join("");
    if (prevMed && snap.inventory.some((it) => it.medicine_id === prevMed)) {
      medSelect.value = prevMed;
    }
    updateSelectedMedHint();

    // Destination wards (exclude Central Pharmacy)
    const destSelect = document.getElementById("order-destination");
    const prevDest = destSelect.value;
    const wardLocs = snap.locations.filter((l) => l.room_number !== "CENTRAL-PHARMACY");
    destSelect.innerHTML = wardLocs
      .map((l) => `<option value="${esc(l.room_number)}">${esc(l.label)}</option>`)
      .join("");
    if (prevDest && wardLocs.some((l) => l.room_number === prevDest)) {
      destSelect.value = prevDest;
    } else if (snap.user.ward_number && wardLocs.some((l) => l.room_number === snap.user.ward_number)) {
      destSelect.value = snap.user.ward_number;
    }

    // Latest order employee PIN card
    const otpCard = document.getElementById("latest-otp-card");
    const snapLatest =
      (state.latestOtpOrderId && snap.orders.find((o) => o.order_id === state.latestOtpOrderId)) ||
      snap.orders.find((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED" && o.verification_pin);
    let latestOrder = snapLatest;
    if (
      state.latestPlacedOrder &&
      snapLatest &&
      snapLatest.order_id === state.latestPlacedOrder.order_id &&
      !snapLatest.verification_pin
    ) {
      latestOrder = Object.assign({}, snapLatest, {
        verification_pin: state.latestPlacedOrder.verification_pin,
      });
    }

    if (latestOrder && latestOrder.status !== "DELIVERED" && latestOrder.status !== "CANCELLED" && latestOrder.verification_pin) {
      otpCard.classList.remove("hidden");
      document.getElementById("otp-card-title").textContent = `${latestOrder.order_id} · ${latestOrder.medicine_name} × ${latestOrder.quantity}`;
      document.getElementById("otp-card-pin").textContent = latestOrder.verification_pin;
      document.getElementById("otp-card-staff").textContent = latestOrder.requested_by_id;
      document.getElementById("otp-card-robot").textContent = latestOrder.assigned_robot_id || "Queued (Pending)";
      document.getElementById("otp-card-ward").textContent = latestOrder.destination_room;
      otpCard.dataset.orderId = latestOrder.order_id;
      otpCard.dataset.pin = latestOrder.verification_pin;
    } else {
      otpCard.classList.add("hidden");
    }

    // Orders list
    const listEl = document.getElementById("orders-list");
    const filtered = snap.orders.filter((o) => {
      if (state.orderFilter === "ACTIVE") return o.status !== "DELIVERED" && o.status !== "CANCELLED";
      if (state.orderFilter === "DELIVERED") return o.status === "DELIVERED";
      return true;
    });

    if (filtered.length === 0) {
      listEl.innerHTML = `<p class="muted">No orders match this filter yet.</p>`;
    } else {
      listEl.innerHTML = filtered
        .map((o) => {
          const statusClass = o.ready_for_otp ? "arrived" : o.status.toLowerCase();
          const statusText = o.ready_for_otp ? "READY FOR OTP" : o.status;
          const canCancel = o.status !== "DELIVERED" && o.status !== "CANCELLED";
          return `
            <div class="order-card">
              <div class="order-top">
                <span class="order-id">${esc(o.order_id)} · ${esc(o.medicine_name)} × ${o.quantity}</span>
                <span class="status-pill ${statusClass}">${esc(statusText)}</span>
              </div>
              <div class="order-details">
                <span>To: <strong>${esc(o.destination_room)}</strong> (Floor ${o.destination_floor})</span>
                <span>Staff: <strong>${esc(o.requested_by_name)}</strong> (${esc(o.requested_by_id)})</span>
                <span>Unit: <strong>${esc(o.assigned_robot_id || "Pending")}</strong></span>
              </div>
              <div class="order-actions">
                <div>
                  ${
                    o.status === "CANCELLED"
                      ? `<span class="muted">Order cancelled</span>`
                      : o.verification_pin
                      ? `<span>Your PIN: <code class="inline-otp">${esc(o.verification_pin)}</code></span>`
                      : `<span class="muted">Locked to ${esc(o.requested_by_id)}'s personal PIN</span>`
                  }
                </div>
                <div class="inline-actions">
                  ${
                    canCancel
                      ? `<button type="button" class="btn btn-primary btn-sm" data-goto-robot="${esc(o.order_id)}">Enter PIN on robot</button>
                         <button type="button" class="btn btn-danger btn-sm" data-cancel-order="${esc(o.order_id)}">Cancel</button>`
                      : `<span class="muted">${esc(o.completed_at || o.timestamp)}</span>`
                  }
                </div>
              </div>
            </div>
          `;
        })
        .join("");
    }

    // Notifications
    const notifEl = document.getElementById("notifications-list");
    if (snap.notifications.length === 0) {
      notifEl.innerHTML = `<li class="muted">No arrival notifications yet.</li>`;
    } else {
      notifEl.innerHTML = snap.notifications.map((n) => `<li>${esc(n)}</li>`).join("");
    }
  }

  function updateSelectedMedHint() {
    if (!state.snapshot) return;
    const snap = state.snapshot;
    const medId = document.getElementById("order-medicine").value;
    const item = snap.inventory.find((it) => it.medicine_id === medId);
    const hint = document.getElementById("selected-med-meta");
    const warnBox = document.getElementById("doctor-only-warning");
    const submitBtn = document.getElementById("order-submit-btn");

    if (!item) {
      hint.textContent = "";
      warnBox.classList.add("hidden");
      submitBtn.disabled = false;
      submitBtn.textContent = "Place order";
      return;
    }

    const authText = item.doctor_only ? "Doctor authorization required" : "Standard staff access";
    hint.textContent = `Category: ${item.category} · Available: ${item.available_quantity} (${item.reserved} reserved) · ${authText}`;

    // Determine effective staff user (self for STAFF, selected staff for ADMIN / PHARMACIST)
    let effectiveStaff = snap.user.role === "STAFF" ? snap.user : null;
    if (snap.user.role === "ADMIN" || snap.user.role === "PHARMACIST") {
      const selectedStaffId = document.getElementById("order-staff-id").value;
      effectiveStaff = snap.users.find((u) => u.user_id === selectedStaffId) || null;
    }

    if (item.doctor_only && (!effectiveStaff || effectiveStaff.staff_type !== "DOCTOR")) {
      warnBox.textContent = `${item.name} can only be ordered by a Doctor. Sign in as Dr. Kapoor (STF-12) or Dr. Nair (STF-14) to place this order.`;
      warnBox.classList.remove("hidden");
      submitBtn.disabled = true;
      submitBtn.textContent = "Doctor authorization required";
    } else {
      warnBox.classList.add("hidden");
      submitBtn.disabled = false;
      submitBtn.textContent = "Place order";
    }
  }

  function renderRobotTab(snap) {
    const activeOrders = snap.orders.filter((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED");
    if (!state.selectedRobotOrderId || !activeOrders.some((o) => o.order_id === state.selectedRobotOrderId)) {
      state.selectedRobotOrderId = activeOrders.length > 0 ? activeOrders[0].order_id : null;
    }

    const listEl = document.getElementById("robot-pending-list");
    if (activeOrders.length === 0) {
      listEl.innerHTML = `<p class="muted">No orders currently awaiting robot OTP verification. Place an order in Ward Orders first.</p>`;
    } else {
      listEl.innerHTML = activeOrders
        .map((o) => {
          const selected = o.order_id === state.selectedRobotOrderId ? "selected" : "";
          const badgeClass = o.ready_for_otp ? "arrived" : "pending";
          const badgeLabel = o.ready_for_otp ? "ARRIVED · READY FOR OTP" : o.assigned_robot_id ? "AT PHARMACY" : "QUEUED";
          return `
            <div class="order-card ${selected}" data-select-robot-order="${esc(o.order_id)}" style="cursor:pointer;">
              <div class="order-top">
                <span class="order-id">${esc(o.order_id)} · ${esc(o.medicine_name)} × ${o.quantity}</span>
                <span class="status-pill ${badgeClass}">${badgeLabel}</span>
              </div>
              <div class="order-details">
                <span>Ward: <strong>${esc(o.destination_room)}</strong></span>
                <span>Staff ID: <strong>${esc(o.requested_by_id)}</strong></span>
                <span>Robot: <strong>${esc(o.assigned_robot_id || "Pending")}</strong></span>
              </div>
            </div>
          `;
        })
        .join("");
    }

    const selectedOrder = activeOrders.find((o) => o.order_id === state.selectedRobotOrderId) || null;
    const unitEl = document.getElementById("terminal-robot-id");
    const summaryEl = document.getElementById("terminal-order-summary");
    const lockBadge = document.getElementById("terminal-lock-badge");
    const pharmNotice = document.getElementById("terminal-pharmacy-notice");
    const staffInput = document.getElementById("terminal-staff-id");
    const submitBtn = document.getElementById("terminal-submit-btn");

    if (!selectedOrder) {
      unitEl.textContent = "NO ACTIVE ORDER SELECTED";
      summaryEl.textContent = "Place a medication order to unlock the cargo bay terminal.";
      lockBadge.textContent = "STANDBY";
      lockBadge.className = "status-pill pending";
      pharmNotice.classList.add("hidden");
      submitBtn.disabled = true;
    } else {
      unitEl.textContent = `${selectedOrder.assigned_robot_id || "UNASSIGNED"} · ${selectedOrder.order_id}`;
      summaryEl.textContent = `${selectedOrder.medicine_name} × ${selectedOrder.quantity} → ${selectedOrder.destination_room} (${selectedOrder.requested_by_name})`;
      if (selectedOrder.ready_for_otp) {
        lockBadge.textContent = "ARRIVED · CARGO LOCKED";
        lockBadge.className = "status-pill locked";
        pharmNotice.classList.add("hidden");
        submitBtn.disabled = false;
      } else {
        lockBadge.textContent = selectedOrder.assigned_robot_id ? "AWAITING PHARMACY LOAD" : "NO ROBOT FREE";
        lockBadge.className = "status-pill pending";
        pharmNotice.classList.remove("hidden");
        submitBtn.disabled = true;
      }
      if (!staffInput.value || staffInput.dataset.boundOrder !== selectedOrder.order_id) {
        staffInput.value = selectedOrder.requested_by_id;
        staffInput.dataset.boundOrder = selectedOrder.order_id;
      }
    }
  }

  function renderPharmacyTab(snap) {
    const lowItems = snap.inventory.filter((it) => it.is_low_stock);
    const banner = document.getElementById("low-stock-banner");
    if (lowItems.length > 0) {
      banner.textContent = `Low stock alert: ${lowItems.map((i) => `${i.name} (${i.available_quantity}/${i.threshold_limit})`).join(", ")}`;
      banner.classList.remove("hidden");
    } else {
      banner.classList.add("hidden");
    }

    // Pharmacy queue (orders not delivered/cancelled)
    const queueEl = document.getElementById("pharmacy-orders-list");
    const openOrders = snap.orders.filter((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED");
    if (openOrders.length === 0) {
      queueEl.innerHTML = `<p class="muted">No active orders in the pharmacy queue.</p>`;
    } else {
      queueEl.innerHTML = openOrders
        .map((o) => {
          const loaded = o.pharmacy_loaded;
          return `
            <div class="order-card">
              <div class="order-top">
                <span class="order-id">${esc(o.order_id)} · ${esc(o.medicine_name)} × ${o.quantity}</span>
                <span class="status-pill ${loaded ? "arrived" : "pending"}">${loaded ? "CARGO LOADED · AT WARD" : "NEEDS PHARMACY LOAD"}</span>
              </div>
              <div class="order-details">
                <span>Requester: <strong>${esc(o.requested_by_name)}</strong> (${esc(o.requested_by_id)})</span>
                <span>Ward: <strong>${esc(o.destination_room)}</strong></span>
                <span>Unit: <strong>${esc(o.assigned_robot_id || "Pending")}</strong></span>
                <span>Auth: <strong>${o.verification_pin ? esc(o.verification_pin) : "Employee PIN"}</strong></span>
              </div>
              ${
                !loaded
                  ? `<div class="order-actions">
                      <span class="muted">Verify prescription and load cargo onto robot.</span>
                      <button type="button" class="btn btn-primary btn-sm" data-pharmacy-load="${esc(o.order_id)}">Load cargo &amp; dispatch</button>
                    </div>`
                  : ""
              }
            </div>
          `;
        })
        .join("");
    }

    // Inventory table (ID, Medicine, Category, Reserved, Available)
    const canEditInv = snap.user.role === "PHARMACIST" || snap.user.role === "ADMIN";
    const tbody = document.getElementById("inventory-tbody");
    tbody.innerHTML = snap.inventory
      .map((it) => {
        const docBadge = it.doctor_only ? ` <span class="status-pill pending">Doctor Only</span>` : "";
        return `
          <tr>
            <td><strong>${esc(it.medicine_id)}</strong></td>
            <td>${esc(it.name)}${docBadge}</td>
            <td>${esc(it.category)}</td>
            <td>${it.reserved}</td>
            <td><strong>${it.available_quantity}</strong></td>
          </tr>
        `;
      })
      .join("");

    document.getElementById("add-medicine-panel").classList.toggle("hidden", !canEditInv);

    // Alerts feed
    const alertsEl = document.getElementById("alerts-feed");
    if (snap.alerts.length === 0) {
      alertsEl.innerHTML = `<li class="muted">No low-stock alerts triggered.</li>`;
    } else {
      alertsEl.innerHTML = snap.alerts.map((a) => `<li class="alert-item">${esc(a)}</li>`).join("");
    }
  }

  function renderAdminTab(snap) {
    document.getElementById("skip-transit-toggle").checked = Boolean(snap.settings.skip_robot_transit);
    const isAdmin = snap.user.role === "ADMIN";

    // Fleet grid
    const fleetEl = document.getElementById("fleet-grid");
    fleetEl.innerHTML = snap.robots
      .map((r) => {
        const lowBat = r.battery_level <= 20;
        const badgeClass =
          r.status === "IDLE"
            ? "ok"
            : r.status === "MAINTENANCE"
            ? "danger"
            : r.status === "CHARGING"
            ? "pending"
            : "arrived";
        return `
          <div class="fleet-card">
            <div class="order-top">
              <strong>${esc(r.robot_id)}</strong>
              <span class="status-pill ${badgeClass}">${esc(r.status)}</span>
            </div>
            <div>
              <div class="order-details">
                <span>Battery: <strong>${r.battery_level}%</strong></span>
                <span>Dispatchable (&gt;25%): <strong>${r.eligible_for_dispatch ? "Yes" : "No"}</strong></span>
              </div>
              <div class="battery-bar mt-md" style="margin-top:6px;">
                <div class="battery-fill ${lowBat ? "low" : ""}" style="width:${Math.min(100, Math.max(0, r.battery_level))}%"></div>
              </div>
            </div>
            <div class="muted">
              Location: ${esc(r.current_location ? `${r.current_location.room_number} (F${r.current_location.floor})` : "N/A")} ·
              Cargo: ${r.cargo_locked ? "Locked" : "Unlocked"}
            </div>
            ${
              snap.user.role === "ADMIN" || snap.user.role === "PHARMACIST"
                ? `<div class="inline-actions">
                    <button type="button" class="btn btn-secondary btn-sm" data-charge-robot="${esc(r.robot_id)}">Charge 100%</button>
                    ${
                      isAdmin
                        ? `<button type="button" class="btn btn-secondary btn-sm" data-maint-robot="${esc(r.robot_id)}">${
                            r.status === "MAINTENANCE" ? "Clear maint." : "Maintenance"
                          }</button>`
                        : ""
                    }
                  </div>`
                : ""
            }
          </div>
        `;
      })
      .join("");

    // Users table
    document.getElementById("users-tbody").innerHTML = snap.users
      .map(
        (u) => `
        <tr>
          <td><strong>${esc(u.user_id)}</strong></td>
          <td>${esc(u.name)}</td>
          <td><span class="role-tag">${esc(u.role === "STAFF" && u.staff_type ? `${u.role} · ${u.staff_type}` : u.role)}</span></td>
          <td>${esc(u.ward_number ? `${u.ward_number} (${u.department || ""})` : "Central Operations")}</td>
        </tr>
      `
      )
      .join("");

    // Ward dropdown for new user
    const wardSelect = document.getElementById("new-user-ward");
    const wardLocs = snap.locations.filter((l) => l.room_number !== "CENTRAL-PHARMACY");
    wardSelect.innerHTML = wardLocs.map((l) => `<option value="${esc(l.room_number)}">${esc(l.room_number)}</option>`).join("");

    document.getElementById("add-user-form").classList.toggle("hidden", !isAdmin);

    // Audit log
    const auditEl = document.getElementById("audit-feed");
    auditEl.innerHTML = snap.audit_log
      .map(
        (entry) => `
        <li>
          <div class="audit-meta">
            <span><strong>${esc(entry.category)}</strong> · ${esc(entry.actor)}</span>
            <span>${esc(entry.timestamp)}</span>
          </div>
          <div>${esc(entry.message)}</div>
        </li>
      `
      )
      .join("");
  }

  // ------------------------------------------------------------------
  // Event Wiring
  // ------------------------------------------------------------------

  document.getElementById("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const uid = document.getElementById("login-user-id").value.trim();
    const pw = document.getElementById("login-password").value;
    await handleLogin(uid, pw);
  });

  document.querySelectorAll(".demo-pill").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const uid = btn.dataset.uid;
      document.getElementById("login-user-id").value = uid;
      document.getElementById("login-password").value = "pass123";
      await handleLogin(uid, "pass123");
    });
  });

  document.getElementById("logout-btn").addEventListener("click", async () => {
    try {
      await api("/api/auth/logout", { method: "POST", body: "{}" });
    } catch (_) {}
    clearSession();
  });

  document.querySelectorAll(".nav-tab").forEach((tab) => {
    tab.addEventListener("click", () => setActiveTab(tab.dataset.tab));
  });

  document.getElementById("order-medicine").addEventListener("change", updateSelectedMedHint);
  document.getElementById("order-staff-id").addEventListener("change", updateSelectedMedHint);

  document.getElementById("order-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errBox = document.getElementById("order-form-error");
    errBox.classList.add("hidden");

    const payload = {
      medicine_id: document.getElementById("order-medicine").value,
      quantity: Number(document.getElementById("order-quantity").value),
      destination_room: document.getElementById("order-destination").value,
    };
    if (state.snapshot && (state.snapshot.user.role === "ADMIN" || state.snapshot.user.role === "PHARMACIST")) {
      payload.staff_id = document.getElementById("order-staff-id").value;
    }

    try {
      const res = await api("/api/orders", { method: "POST", body: JSON.stringify(payload) });
      state.snapshot = res.snapshot;
      state.latestOtpOrderId = res.order.order_id;
      state.latestPlacedOrder = res.order;
      state.selectedRobotOrderId = res.order.order_id;
      document.getElementById("terminal-pin-input").value = "";
      document.getElementById("terminal-feedback").classList.add("hidden");
      renderAll();
      showToast(`Order ${res.order.order_id} placed — Enter ${res.order.requested_by_id} + PIN ${res.order.verification_pin} on robot`);
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove("hidden");
      // Refresh state in case a low-stock alert was triggered on rejection
      try {
        state.snapshot = await api("/api/state", { method: "GET" });
        renderAll();
      } catch (_) {}
    }
  });

  document.getElementById("open-robot-for-latest").addEventListener("click", () => {
    const card = document.getElementById("latest-otp-card");
    if (card.dataset.orderId) {
      state.selectedRobotOrderId = card.dataset.orderId;
    }
    document.getElementById("terminal-feedback").classList.add("hidden");
    renderRobotTab(state.snapshot);
    setActiveTab("robot");
    document.getElementById("terminal-pin-input").focus();
  });

  document.getElementById("copy-otp-btn").addEventListener("click", async () => {
    const pin = document.getElementById("latest-otp-card").dataset.pin;
    if (!pin) return;
    try {
      await navigator.clipboard.writeText(pin);
      showToast(`Copied OTP ${pin}`);
    } catch (_) {
      showToast(`OTP: ${pin}`);
    }
  });

  document.querySelectorAll(".filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      state.orderFilter = chip.dataset.filter;
      document.querySelectorAll(".filter-chip").forEach((c) => c.classList.toggle("active", c === chip));
      renderWardTab(state.snapshot);
    });
  });

  // Delegated clicks for orders list & pharmacy & fleet
  document.addEventListener("click", async (e) => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;

    const gotoBtn = target.closest("[data-goto-robot]");
    if (gotoBtn) {
      state.selectedRobotOrderId = gotoBtn.getAttribute("data-goto-robot");
      document.getElementById("terminal-feedback").classList.add("hidden");
      renderRobotTab(state.snapshot);
      setActiveTab("robot");
      document.getElementById("terminal-pin-input").focus();
      return;
    }

    const cancelBtn = target.closest("[data-cancel-order]");
    if (cancelBtn) {
      const orderId = cancelBtn.getAttribute("data-cancel-order");
      try {
        const res = await api(`/api/orders/${encodeURIComponent(orderId)}/cancel`, { method: "POST", body: "{}" });
        state.snapshot = res.snapshot;
        renderAll();
        showToast(`Order ${orderId} cancelled & stock released`);
      } catch (err) {
        showToast(err.message, "error");
      }
      return;
    }

    const selectRobotOrder = target.closest("[data-select-robot-order]");
    if (selectRobotOrder) {
      state.selectedRobotOrderId = selectRobotOrder.getAttribute("data-select-robot-order");
      document.getElementById("terminal-pin-input").value = "";
      document.getElementById("terminal-feedback").classList.add("hidden");
      renderRobotTab(state.snapshot);
      return;
    }

    const pharmLoadBtn = target.closest("[data-pharmacy-load]");
    if (pharmLoadBtn) {
      const orderId = pharmLoadBtn.getAttribute("data-pharmacy-load");
      try {
        const res = await api(`/api/orders/${encodeURIComponent(orderId)}/pharmacy-load`, { method: "POST", body: "{}" });
        state.snapshot = res.snapshot;
        renderAll();
        showToast(`${orderId} loaded & dispatched to ward`);
      } catch (err) {
        showToast(err.message, "error");
      }
      return;
    }

    const restockBtn = target.closest("[data-restock-btn]");
    if (restockBtn) {
      const medId = restockBtn.getAttribute("data-restock-btn");
      const qtyInput = document.querySelector(`[data-restock-qty="${medId}"]`);
      const amount = Number(qtyInput ? qtyInput.value : 0);
      try {
        const res = await api("/api/inventory/restock", {
          method: "POST",
          body: JSON.stringify({ medicine_id: medId, amount }),
        });
        state.snapshot = res.snapshot;
        renderAll();
        showToast(`Restocked ${res.item.name} (+${amount})`);
      } catch (err) {
        showToast(err.message, "error");
      }
      return;
    }

    const chargeBtn = target.closest("[data-charge-robot]");
    if (chargeBtn) {
      const robotId = chargeBtn.getAttribute("data-charge-robot");
      try {
        const res = await api(`/api/robots/${encodeURIComponent(robotId)}/charge`, { method: "POST", body: "{}" });
        state.snapshot = res.snapshot;
        renderAll();
        showToast(`${robotId} charged to 100% (IDLE)`);
      } catch (err) {
        showToast(err.message, "error");
      }
      return;
    }

    const maintBtn = target.closest("[data-maint-robot]");
    if (maintBtn) {
      const robotId = maintBtn.getAttribute("data-maint-robot");
      try {
        const res = await api(`/api/robots/${encodeURIComponent(robotId)}/maintenance`, { method: "POST", body: "{}" });
        state.snapshot = res.snapshot;
        renderAll();
        showToast(`${robotId} status: ${res.robot.status}`);
      } catch (err) {
        showToast(err.message, "error");
      }
    }
  });

  // Robot Keypad buttons
  document.querySelectorAll(".key-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = document.getElementById("terminal-pin-input");
      const key = btn.dataset.key;
      const action = btn.dataset.action;
      if (key !== undefined) {
        if (input.value.length < 6) {
          input.value += key;
        }
      } else if (action === "clear") {
        input.value = "";
      } else if (action === "back") {
        input.value = input.value.slice(0, -1);
      }
      input.focus();
    });
  });

  document.getElementById("terminal-quick-load-btn").addEventListener("click", async () => {
    if (!state.selectedRobotOrderId) return;
    try {
      const res = await api(`/api/orders/${encodeURIComponent(state.selectedRobotOrderId)}/pharmacy-load`, {
        method: "POST",
        body: "{}",
      });
      state.snapshot = res.snapshot;
      renderAll();
      showToast(`${state.selectedRobotOrderId} arrived at ward — enter OTP now`);
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  document.getElementById("robot-otp-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.selectedRobotOrderId) return;
    const feedback = document.getElementById("terminal-feedback");
    feedback.classList.add("hidden");

    const staffId = document.getElementById("terminal-staff-id").value.trim();
    const pin = document.getElementById("terminal-pin-input").value.trim();

    try {
      const res = await api(`/api/orders/${encodeURIComponent(state.selectedRobotOrderId)}/verify-otp`, {
        method: "POST",
        body: JSON.stringify({ staff_id: staffId, pin }),
      });
      state.snapshot = res.snapshot;
      document.getElementById("terminal-pin-input").value = "";
      feedback.className = "alert-banner ok";
      feedback.textContent = `Cargo bay unlatched! ${res.order.order_id} marked DELIVERED and ${res.order.quantity} units deducted from stock.`;
      feedback.classList.remove("hidden");
      renderAll();
      showToast(`Order ${res.order.order_id} completed`);
    } catch (err) {
      feedback.className = "alert-banner error";
      feedback.textContent = err.message;
      feedback.classList.remove("hidden");
      try {
        state.snapshot = await api("/api/state", { method: "GET" });
        renderAdminTab(state.snapshot);
      } catch (_) {}
    }
  });

  // Add medicine
  document.getElementById("add-medicine-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      medicine_id: document.getElementById("new-med-id").value.trim(),
      name: document.getElementById("new-med-name").value.trim(),
      category: document.getElementById("new-med-cat").value.trim(),
      required_temp: Number(document.getElementById("new-med-temp").value),
      quantity: Number(document.getElementById("new-med-qty").value),
      threshold_limit: Number(document.getElementById("new-med-thresh").value),
      doctor_only: document.getElementById("new-med-doctor-only").checked,
    };
    try {
      const res = await api("/api/inventory/add", { method: "POST", body: JSON.stringify(payload) });
      state.snapshot = res.snapshot;
      e.target.reset();
      renderAll();
      showToast(`Added ${res.item.name} to inventory`);
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Add user
  document.getElementById("add-user-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const ward = document.getElementById("new-user-ward").value;
    const payload = {
      user_id: document.getElementById("new-user-id").value.trim(),
      name: document.getElementById("new-user-name").value.trim(),
      role: document.getElementById("new-user-role").value,
      department: ward.split("-")[0] || "General",
      ward_number: ward,
      staff_type: document.getElementById("new-user-staff-type").value,
    };
    try {
      const res = await api("/api/users", { method: "POST", body: JSON.stringify(payload) });
      state.snapshot = res.snapshot;
      e.target.reset();
      renderAll();
      showToast(`Created user ${res.user.user_id}`);
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Workflow toggle & Reset
  document.getElementById("skip-transit-toggle").addEventListener("change", async (e) => {
    try {
      const res = await api("/api/settings", {
        method: "POST",
        body: JSON.stringify({ skip_robot_transit: e.target.checked }),
      });
      state.snapshot = res.snapshot;
      renderAll();
      showToast(e.target.checked ? "Direct OTP Mode enabled" : "Manual Pharmacy Load required");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  document.getElementById("reset-demo-btn").addEventListener("click", async () => {
    try {
      const res = await api("/api/reset", { method: "POST", body: "{}" });
      state.snapshot = res.snapshot;
      state.latestOtpOrderId = null;
      state.selectedRobotOrderId = null;
      document.getElementById("terminal-feedback").classList.add("hidden");
      renderAll();
      showToast("Demo data reset to initial hospital state");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  loadInitialState();
})();
