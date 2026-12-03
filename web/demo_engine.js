(function () {
  "use strict";

  const STORAGE_KEY = "mediflow_static_db_v2";

  const DEFAULT_LOCATIONS = [
    { floor: 1, room_number: "CENTRAL-PHARMACY", x_coord: 0.0, y_coord: 0.0, label: "Central Pharmacy (Floor 1)" },
    { floor: 2, room_number: "ICU-204", x_coord: 25.0, y_coord: 12.0, label: "Intensive Care Unit — ICU-204 (Floor 2)" },
    { floor: 2, room_number: "WARD-201", x_coord: 20.0, y_coord: 10.0, label: "General Ward — WARD-201 (Floor 2)" },
    { floor: 3, room_number: "CARD-302", x_coord: 32.0, y_coord: 18.0, label: "Cardiology — CARD-302 (Floor 3)" },
    { floor: 1, room_number: "ER-101", x_coord: 14.0, y_coord: 6.0, label: "Emergency Room — ER-101 (Floor 1)" },
    { floor: 4, room_number: "PED-401", x_coord: 18.0, y_coord: 22.0, label: "Pediatrics — PED-401 (Floor 4)" },
  ];

  function nowStr() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function createSeedState() {
    return {
      order_seq: 1001,
      skip_robot_transit: true,
      sessions: {},
      users: [
        { user_id: "STF-07", name: "Nurse Priya", role: "STAFF", department: "ICU", ward_number: "ICU-204", staff_type: "NURSE", personal_pin: "4821", password: "pass123" },
        { user_id: "STF-01", name: "Nurse Rao", role: "STAFF", department: "General Medicine", ward_number: "WARD-201", staff_type: "NURSE", personal_pin: "3104", password: "pass123" },
        { user_id: "STF-12", name: "Dr. Kapoor", role: "STAFF", department: "Cardiology", ward_number: "CARD-302", staff_type: "DOCTOR", personal_pin: "7712", password: "pass123" },
        { user_id: "STF-14", name: "Dr. Nair", role: "STAFF", department: "Anesthesiology", ward_number: "ICU-204", staff_type: "DOCTOR", personal_pin: "6414", password: "pass123" },
        { user_id: "PHM-02", name: "Dr. Mehta", role: "PHARMACIST", password: "pass123" },
        { user_id: "PHM-01", name: "Pharmacist Ali", role: "PHARMACIST", password: "pass123" },
        { user_id: "ADM-01", name: "Admin Sharma", role: "ADMIN", password: "pass123" },
      ],
      inventory: [
        { medicine_id: "MED-101", name: "Amoxicillin 500mg", category: "Antibiotic", required_temp: 20.0, doctor_only: false, quantity: 18, reserved: 0, threshold_limit: 5 },
        { medicine_id: "MED-102", name: "Insulin Glargine", category: "Endocrine", required_temp: 4.0, doctor_only: false, quantity: 10, reserved: 0, threshold_limit: 5 },
        { medicine_id: "MED-103", name: "Epinephrine 1mg/mL", category: "Emergency", required_temp: 20.0, doctor_only: false, quantity: 8, reserved: 0, threshold_limit: 4 },
        { medicine_id: "MED-104", name: "Ceftriaxone 1g IV", category: "Antibiotic", required_temp: 15.0, doctor_only: false, quantity: 14, reserved: 0, threshold_limit: 6 },
        { medicine_id: "MED-105", name: "Heparin 5000 IU", category: "Anticoagulant", required_temp: 22.0, doctor_only: false, quantity: 7, reserved: 0, threshold_limit: 5 },
        { medicine_id: "MED-106", name: "Morphine Sulfate 10mg", category: "Analgesic (Opioid)", required_temp: 20.0, doctor_only: true, quantity: 12, reserved: 0, threshold_limit: 4 },
        { medicine_id: "MED-107", name: "Azithromycin 500mg", category: "Antibiotic", required_temp: 20.0, doctor_only: false, quantity: 24, reserved: 0, threshold_limit: 6 },
        { medicine_id: "MED-108", name: "Vancomycin 1g IV", category: "Antibiotic", required_temp: 4.0, doctor_only: false, quantity: 15, reserved: 0, threshold_limit: 5 },
        { medicine_id: "MED-109", name: "Paracetamol 1g IV", category: "Analgesic", required_temp: 20.0, doctor_only: false, quantity: 35, reserved: 0, threshold_limit: 10 },
        { medicine_id: "MED-110", name: "Ondansetron 4mg", category: "Antiemetic", required_temp: 20.0, doctor_only: false, quantity: 28, reserved: 0, threshold_limit: 8 },
        { medicine_id: "MED-111", name: "Furosemide 40mg IV", category: "Cardiovascular", required_temp: 20.0, doctor_only: false, quantity: 22, reserved: 0, threshold_limit: 6 },
        { medicine_id: "MED-112", name: "Metoprolol 5mg IV", category: "Cardiovascular", required_temp: 20.0, doctor_only: false, quantity: 16, reserved: 0, threshold_limit: 5 },
        { medicine_id: "MED-113", name: "Atropine Sulfate 0.6mg", category: "Emergency", required_temp: 20.0, doctor_only: false, quantity: 10, reserved: 0, threshold_limit: 4 },
        { medicine_id: "MED-114", name: "Amiodarone 150mg", category: "Cardiovascular", required_temp: 22.0, doctor_only: false, quantity: 12, reserved: 0, threshold_limit: 4 },
        { medicine_id: "MED-115", name: "Norepinephrine 4mg", category: "Critical Care", required_temp: 20.0, doctor_only: false, quantity: 9, reserved: 0, threshold_limit: 4 },
        { medicine_id: "MED-116", name: "Dopamine 200mg/5mL", category: "Critical Care", required_temp: 20.0, doctor_only: false, quantity: 11, reserved: 0, threshold_limit: 4 },
        { medicine_id: "MED-117", name: "Salbutamol Nebulizer 2.5mg", category: "Respiratory", required_temp: 20.0, doctor_only: false, quantity: 30, reserved: 0, threshold_limit: 8 },
        { medicine_id: "MED-118", name: "Hydrocortisone 100mg", category: "Corticosteroid", required_temp: 20.0, doctor_only: false, quantity: 20, reserved: 0, threshold_limit: 6 },
        { medicine_id: "MED-119", name: "Pantoprazole 40mg IV", category: "Gastrointestinal", required_temp: 20.0, doctor_only: false, quantity: 26, reserved: 0, threshold_limit: 7 },
        { medicine_id: "MED-120", name: "Enoxaparin 40mg", category: "Anticoagulant", required_temp: 20.0, doctor_only: false, quantity: 14, reserved: 0, threshold_limit: 5 },
        { medicine_id: "MED-121", name: "Meropenem 1g IV", category: "Antibiotic", required_temp: 20.0, doctor_only: false, quantity: 13, reserved: 0, threshold_limit: 5 },
        { medicine_id: "MED-122", name: "Piperacillin-Tazobactam 4.5g", category: "Antibiotic", required_temp: 20.0, doctor_only: false, quantity: 16, reserved: 0, threshold_limit: 5 },
        { medicine_id: "MED-123", name: "Midazolam 5mg/mL", category: "Sedative", required_temp: 20.0, doctor_only: true, quantity: 10, reserved: 0, threshold_limit: 4 },
        { medicine_id: "MED-124", name: "Propofol 1% 20mL", category: "Anesthesia", required_temp: 15.0, doctor_only: true, quantity: 14, reserved: 0, threshold_limit: 5 },
        { medicine_id: "MED-125", name: "Normal Saline 0.9% 500mL", category: "IV Fluids", required_temp: 22.0, doctor_only: false, quantity: 40, reserved: 0, threshold_limit: 12 },
        { medicine_id: "MED-126", name: "Potassium Chloride 15% IV", category: "Electrolyte", required_temp: 20.0, doctor_only: false, quantity: 18, reserved: 0, threshold_limit: 6 },
        { medicine_id: "MED-127", name: "Ketamine 50mg/mL", category: "Anesthesia", required_temp: 20.0, doctor_only: true, quantity: 10, reserved: 0, threshold_limit: 4 },
        { medicine_id: "MED-128", name: "Fentanyl 50mcg/mL", category: "Anesthesia / Opioid", required_temp: 20.0, doctor_only: true, quantity: 8, reserved: 0, threshold_limit: 3 },
        { medicine_id: "MED-129", name: "Bupivacaine 0.5%", category: "Local Anesthesia", required_temp: 20.0, doctor_only: true, quantity: 14, reserved: 0, threshold_limit: 4 },
        { medicine_id: "MED-130", name: "Rocuronium 10mg/mL", category: "Anesthesia / Paralytic", required_temp: 4.0, doctor_only: true, quantity: 9, reserved: 0, threshold_limit: 3 },
      ],
      robots: [
        { robot_id: "AMR-01", battery_level: 88.0, status: "IDLE", cargo_locked: true, current_location: { floor: 1, room_number: "STAGING", x_coord: 2.0, y_coord: 1.0 }, destination: null, distress_alerts: [] },
        { robot_id: "AMR-02", battery_level: 74.0, status: "IDLE", cargo_locked: true, current_location: { floor: 1, room_number: "STAGING-B", x_coord: 4.0, y_coord: 1.0 }, destination: null, distress_alerts: [] },
        { robot_id: "AMR-03", battery_level: 18.0, status: "CHARGING", cargo_locked: true, current_location: { floor: 1, room_number: "CHARGING-DOCK", x_coord: 1.0, y_coord: 4.0 }, destination: null, distress_alerts: [] },
      ],
      orders: [],
      alerts: [],
      notifications: [],
      audit_log: [{ timestamp: nowStr(), category: "SYSTEM", actor: "SYSTEM", message: "Hospital delivery platform initialized (GitHub Pages Static Mode)." }],
    };
  }

  function loadDB() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    const seeded = createSeedState();
    saveDB(seeded);
    return seeded;
  }

  function saveDB(db) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  }

  function logEvent(db, category, message, actor = "SYSTEM") {
    db.audit_log.unshift({ timestamp: nowStr(), category, actor, message });
    if (db.audit_log.length > 150) db.audit_log = db.audit_log.slice(0, 150);
  }

  function publicUser(u, includePin = false) {
    const out = { user_id: u.user_id, name: u.name, role: u.role };
    if (u.role === "STAFF") {
      out.department = u.department;
      out.ward_number = u.ward_number;
      out.staff_type = u.staff_type || "NURSE";
      if (includePin) out.personal_pin = u.personal_pin || "1234";
    }
    return out;
  }

  function serializeItem(it) {
    const avail = it.quantity - it.reserved;
    return {
      medicine_id: it.medicine_id,
      name: it.name,
      category: it.category,
      required_temp: it.required_temp,
      doctor_only: Boolean(it.doctor_only),
      quantity: it.quantity,
      reserved: it.reserved,
      available_quantity: avail,
      threshold_limit: it.threshold_limit,
      is_low_stock: avail < it.threshold_limit,
    };
  }

  function serializeRobot(r) {
    return {
      robot_id: r.robot_id,
      battery_level: r.battery_level,
      status: r.status,
      cargo_locked: r.cargo_locked,
      eligible_for_dispatch: r.status === "IDLE" && r.battery_level > 25.0,
      current_location: r.current_location,
      destination: r.destination,
      distress_alerts: r.distress_alerts || [],
    };
  }

  function serializeOrder(db, o, viewerId = null) {
    const r = o.assigned_robot_id ? db.robots.find((rb) => rb.robot_id === o.assigned_robot_id) : null;
    const canSeePin = viewerId === null || viewerId === o.requested_by_id;
    return Object.assign({}, o, {
      verification_pin: canSeePin ? o.verification_pin : null,
      robot_status: r ? r.status : null,
      cargo_locked: r ? r.cargo_locked : true,
      ready_for_otp: Boolean(r && r.status === "ARRIVED" && o.status !== "DELIVERED" && o.status !== "CANCELLED"),
    });
  }

  function snapshot(db, user) {
    return {
      user: publicUser(user, true),
      users: db.users.map((u) => publicUser(u, false)),
      locations: DEFAULT_LOCATIONS,
      inventory: db.inventory.map(serializeItem),
      alerts: db.alerts.slice(-25).reverse(),
      orders: db.orders.slice().reverse().map((o) => serializeOrder(db, o, user.user_id)),
      robots: db.robots.map(serializeRobot),
      notifications: db.notifications.slice(-25).reverse(),
      audit_log: db.audit_log.slice(0, 60),
      settings: { skip_robot_transit: Boolean(db.skip_robot_transit) },
    };
  }

  function findAvailableRobot(db) {
    const pharm = DEFAULT_LOCATIONS[0];
    const candidates = db.robots.filter((r) => r.status === "IDLE" && r.battery_level > 25.0);
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      const dist = (r) => {
        if (!r.current_location) return 0;
        const fp = Math.abs(r.current_location.floor - pharm.floor) * 10;
        return Math.hypot(r.current_location.x_coord - pharm.x_coord, r.current_location.y_coord - pharm.y_coord) + fp;
      };
      return dist(a) - dist(b);
    });
    return candidates[0];
  }

  function dispatchPending(db) {
    for (const o of db.orders) {
      if (o.status !== "PENDING") continue;
      const r = findAvailableRobot(db);
      if (!r) break;
      o.assigned_robot_id = r.robot_id;
      o.status = "ASSIGNED";
      r.destination = DEFAULT_LOCATIONS.find((l) => l.room_number === o.destination_room) || null;
      if (db.skip_robot_transit) {
        r.status = "ARRIVED";
        r.cargo_locked = true;
        r.current_location = r.destination;
        o.pharmacy_loaded = true;
        db.notifications.push(`ARRIVAL: Order ${o.order_id} arrived at ${o.destination_room} for ${o.requested_by_name}. Enter PIN to unlock.`);
      } else {
        r.status = "WAITING_FOR_CARGO";
        o.pharmacy_loaded = false;
      }
    }
  }

  function getAuthUser(db, token) {
    if (!token) return null;
    const uid = db.sessions[token];
    if (!uid) return null;
    return db.users.find((u) => u.user_id === uid) || null;
  }

  function err(msg) {
    throw new Error(msg);
  }

  window.MediFlowStaticEngine = {
    async request(path, method = "GET", body = {}, token = null) {
      const db = loadDB();

      if (path === "/api/auth/login" && method === "POST") {
        const uid = String(body.user_id || "").trim().toUpperCase();
        const pw = String(body.password || "");
        const u = db.users.find((x) => x.user_id === uid);
        if (!u || !pw || pw !== u.password) {
          logEvent(db, "AUTH", `Failed login attempt for user '${uid}'.`, uid || "UNKNOWN");
          saveDB(db);
          err("Invalid User ID or password.");
        }
        const tok = `static_${Math.random().toString(36).slice(2)}_${Date.now()}`;
        db.sessions[tok] = u.user_id;
        logEvent(db, "AUTH", `${u.name} (${u.role}) signed in.`, u.user_id);
        saveDB(db);
        return { token: tok, user: publicUser(u) };
      }

      if (path === "/api/auth/logout" && method === "POST") {
        if (token && db.sessions[token]) {
          delete db.sessions[token];
          saveDB(db);
        }
        return { ok: true };
      }

      const user = getAuthUser(db, token);
      if (!user) {
        const e = new Error("Authentication required. Please sign in.");
        e.status = 401;
        throw e;
      }

      if (path === "/api/state" && method === "GET") {
        return snapshot(db, user);
      }

      if (path === "/api/orders" && method === "POST") {
        let requester = user.role === "STAFF" ? user : null;
        if (!requester && (user.role === "ADMIN" || user.role === "PHARMACIST") && body.staff_id) {
          const found = db.users.find((u) => u.user_id === String(body.staff_id).toUpperCase() && u.role === "STAFF");
          if (found) requester = found;
        }
        if (!requester) err("Please select a Ward Staff member (or sign in as Ward Staff) to place orders.");
        const qty = Number(body.quantity || 0);
        if (qty <= 0) err("Quantity must be at least 1.");

        const item = db.inventory.find((i) => i.medicine_id === body.medicine_id);
        if (!item) err(`Medicine '${body.medicine_id}' not found.`);

        if (item.doctor_only && requester.staff_type !== "DOCTOR") {
          logEvent(db, "SECURITY", `Blocked restricted order: ${requester.name} (${requester.user_id}) attempted to order Doctor-only medication '${item.name}'.`, user.user_id);
          saveDB(db);
          err(`Authorization required: '${item.name}' can only be ordered by a Doctor.`);
        }

        const dest = DEFAULT_LOCATIONS.find((l) => l.room_number === body.destination_room);
        if (!dest) err(`Destination ward '${body.destination_room}' not found.`);

        const pin = requester.personal_pin || "1234";

        const avail = item.quantity - item.reserved;
        if (avail < qty) {
          db.alerts.push(`LOW STOCK ALERT: ${item.name} (${item.medicine_id}) — available=${avail}`);
          logEvent(db, "INVENTORY", `Order rejected (Out of Stock): ${item.name} x${qty} requested by ${requester.name} (available=${avail}).`, user.user_id);
          saveDB(db);
          err(`Out of stock for ${item.name}: requested ${qty}, available ${avail}.`);
        }

        item.reserved += qty;
        const newAvail = item.quantity - item.reserved;
        if (newAvail < item.threshold_limit) {
          const msg = `LOW STOCK ALERT: ${item.name} (${item.medicine_id}) — available=${newAvail}`;
          db.alerts.push(msg);
          logEvent(db, "ALERT", msg, "INVENTORY");
        }

        const orderId = `ORD-${db.order_seq++}`;
        const order = {
          order_id: orderId,
          requested_by_id: requester.user_id,
          requested_by_name: requester.name,
          department: requester.department,
          medicine_id: item.medicine_id,
          medicine_name: item.name,
          doctor_only: Boolean(item.doctor_only),
          required_temp: item.required_temp,
          quantity: qty,
          destination_room: dest.room_number,
          destination_floor: dest.floor,
          status: "PENDING",
          verification_pin: pin,
          assigned_robot_id: null,
          pharmacy_loaded: false,
          timestamp: nowStr(),
          completed_at: null,
          verified_by: null,
        };

        const robot = findAvailableRobot(db);
        if (robot) {
          order.assigned_robot_id = robot.robot_id;
          order.status = "ASSIGNED";
          robot.destination = dest;
          robot.cargo_locked = true;
          if (db.skip_robot_transit) {
            robot.status = "ARRIVED";
            robot.current_location = dest;
            order.pharmacy_loaded = true;
            db.notifications.push(`ARRIVAL: Order ${orderId} arrived at ${dest.room_number} for ${requester.name}. Enter PIN to unlock.`);
            logEvent(db, "ORDER", `Order ${orderId} placed by ${requester.name} for ${item.name} x${qty} -> ${dest.room_number}. Assigned ${robot.robot_id}; ready for OTP verification.`, user.user_id);
          } else {
            robot.status = "WAITING_FOR_CARGO";
            logEvent(db, "ORDER", `Order ${orderId} placed by ${requester.name}; ${robot.robot_id} at Central Pharmacy awaiting cargo load.`, user.user_id);
          }
        } else {
          logEvent(db, "ORDER", `Order ${orderId} queued as PENDING (no IDLE robot >25% battery).`, user.user_id);
        }

        db.orders.push(order);
        saveDB(db);
        return { order: serializeOrder(db, order), snapshot: snapshot(db, user) };
      }

      if (path.startsWith("/api/orders/") && path.endsWith("/pharmacy-load") && method === "POST") {
        const orderId = decodeURIComponent(path.split("/")[3]);
        const o = db.orders.find((x) => x.order_id === orderId);
        if (!o) err(`Order '${orderId}' not found.`);
        if (o.status === "DELIVERED" || o.status === "CANCELLED") err(`Order '${orderId}' is already ${o.status}.`);
        if (!o.assigned_robot_id) {
          const r = findAvailableRobot(db);
          if (!r) err("No eligible IDLE robot (>25% battery) available.");
          o.assigned_robot_id = r.robot_id;
        }
        const robot = db.robots.find((r) => r.robot_id === o.assigned_robot_id);
        const dest = DEFAULT_LOCATIONS.find((l) => l.room_number === o.destination_room);
        robot.cargo_locked = true;
        robot.destination = dest || null;
        robot.current_location = dest || robot.current_location;
        robot.status = "ARRIVED";
        o.status = "IN_TRANSIT";
        o.pharmacy_loaded = true;
        db.notifications.push(`ARRIVAL: Order ${orderId} arrived at ${o.destination_room} for ${o.requested_by_name}. Enter PIN to unlock.`);
        logEvent(db, "PHARMACY", `Cargo loaded & dispatched for ${orderId} on ${robot.robot_id} -> arrived at ${o.destination_room}.`, user.user_id);
        saveDB(db);
        return { order: serializeOrder(db, o), snapshot: snapshot(db, user) };
      }

      if (path.startsWith("/api/orders/") && path.endsWith("/verify-otp") && method === "POST") {
        const orderId = decodeURIComponent(path.split("/")[3]);
        const o = db.orders.find((x) => x.order_id === orderId);
        if (!o) err(`Order '${orderId}' not found.`);
        if (o.status === "DELIVERED") err(`Order '${orderId}' is already marked DELIVERED.`);
        if (o.status === "CANCELLED") err(`Order '${orderId}' was cancelled.`);
        const staffId = String(body.staff_id || "").trim().toUpperCase();
        const pin = String(body.pin || "").trim();
        if (!staffId || !pin) err("Both Staff ID and OTP/PIN are required for 2-factor unlock.");
        const robot = db.robots.find((r) => r.robot_id === o.assigned_robot_id);
        if (!robot) err("No robot assigned to this order yet.");
        if (robot.status !== "ARRIVED") err(`Cargo bay cannot unlock yet — ${robot.robot_id} is ${robot.status}.`);
        if (staffId !== o.requested_by_id || pin !== o.verification_pin) {
          logEvent(db, "SECURITY", `Rejected 2FA unlock on ${robot.robot_id} for ${orderId} (entered Staff ID='${staffId}'). Cargo remains locked.`, staffId);
          saveDB(db);
          err("Invalid Staff ID or OTP/PIN. Cargo bay remains locked.");
        }
        const item = db.inventory.find((i) => i.medicine_id === o.medicine_id);
        if (item) {
          item.quantity -= o.quantity;
          item.reserved = Math.max(0, item.reserved - o.quantity);
        }
        o.status = "DELIVERED";
        o.completed_at = nowStr();
        o.verified_by = staffId;
        robot.cargo_locked = true;
        robot.battery_level = Math.max(0, Number((robot.battery_level - 5).toFixed(1)));
        robot.status = robot.battery_level <= 20 ? "CHARGING" : "IDLE";
        logEvent(db, "DELIVERY", `2FA OTP verified for ${orderId} by ${staffId}. Stock deducted (${o.medicine_name} x${o.quantity}); order DELIVERED.`, staffId);
        dispatchPending(db);
        saveDB(db);
        return { order: serializeOrder(db, o), snapshot: snapshot(db, user) };
      }

      if (path.startsWith("/api/orders/") && path.endsWith("/cancel") && method === "POST") {
        const orderId = decodeURIComponent(path.split("/")[3]);
        const o = db.orders.find((x) => x.order_id === orderId);
        if (!o || o.status === "DELIVERED" || o.status === "CANCELLED") err(`Order '${orderId}' cannot be cancelled.`);
        const item = db.inventory.find((i) => i.medicine_id === o.medicine_id);
        if (item) item.reserved = Math.max(0, item.reserved - o.quantity);
        o.status = "CANCELLED";
        if (o.assigned_robot_id) {
          const r = db.robots.find((rb) => rb.robot_id === o.assigned_robot_id);
          if (r && r.status !== "MAINTENANCE") {
            r.cargo_locked = true;
            r.status = r.battery_level <= 20 ? "CHARGING" : "IDLE";
          }
        }
        logEvent(db, "ORDER", `Order ${orderId} cancelled; reserved stock (${o.medicine_name} x${o.quantity}) released.`, user.user_id);
        dispatchPending(db);
        saveDB(db);
        return { order: serializeOrder(db, o), snapshot: snapshot(db, user) };
      }

      if (path === "/api/inventory/add" && method === "POST") {
        if (user.role !== "PHARMACIST" && user.role !== "ADMIN") err("Only Pharmacists or Administrators can add medicines.");
        const mid = String(body.medicine_id || "").trim().toUpperCase();
        const name = String(body.name || "").trim();
        if (!mid || !name) err("Medicine ID and Name are required.");
        if (db.inventory.some((i) => i.medicine_id === mid)) err(`Medicine ID '${mid}' already exists.`);
        const newItem = {
          medicine_id: mid,
          name,
          category: String(body.category || "General").trim() || "General",
          required_temp: Number(body.required_temp || 20),
          doctor_only: Boolean(body.doctor_only),
          quantity: Number(body.quantity || 0),
          reserved: 0,
          threshold_limit: Number(body.threshold_limit || 5),
        };
        db.inventory.push(newItem);
        logEvent(db, "INVENTORY", `Added medicine ${mid} (${name}) qty=${newItem.quantity}.`, user.user_id);
        saveDB(db);
        return { item: serializeItem(newItem), snapshot: snapshot(db, user) };
      }

      if (path.startsWith("/api/robots/") && path.endsWith("/charge") && method === "POST") {
        if (user.role !== "ADMIN" && user.role !== "PHARMACIST") err("Only Administrators or Pharmacists can manage robot charging.");
        const rid = decodeURIComponent(path.split("/")[3]);
        const r = db.robots.find((x) => x.robot_id === rid);
        if (!r) err(`Robot '${rid}' not found.`);
        if (!["IDLE", "CHARGING", "MAINTENANCE"].includes(r.status)) err(`Cannot recharge ${rid} while ${r.status}.`);
        r.battery_level = 100.0;
        r.status = "IDLE";
        logEvent(db, "FLEET", `${rid} charged to 100% and returned to IDLE.`, user.user_id);
        dispatchPending(db);
        saveDB(db);
        return { robot: serializeRobot(r), snapshot: snapshot(db, user) };
      }

      if (path.startsWith("/api/robots/") && path.endsWith("/maintenance") && method === "POST") {
        if (user.role !== "ADMIN") err("Only Administrators can manage maintenance state.");
        const rid = decodeURIComponent(path.split("/")[3]);
        const r = db.robots.find((x) => x.robot_id === rid);
        if (!r) err(`Robot '${rid}' not found.`);
        if (r.status === "MAINTENANCE") {
          r.distress_alerts = [];
          r.status = r.battery_level <= 20 ? "CHARGING" : "IDLE";
          dispatchPending(db);
        } else if (r.status === "IDLE" || r.status === "CHARGING") {
          r.status = "MAINTENANCE";
          r.distress_alerts = [`Manual maintenance hold placed by ${user.name}`];
        } else {
          err(`Cannot toggle maintenance while ${rid} has an active delivery.`);
        }
        saveDB(db);
        return { robot: serializeRobot(r), snapshot: snapshot(db, user) };
      }

      if (path === "/api/users" && method === "POST") {
        if (user.role !== "ADMIN") err("Only Administrators can create user accounts.");
        const uid = String(body.user_id || "").trim().toUpperCase();
        const name = String(body.name || "").trim();
        const role = String(body.role || "STAFF").trim().toUpperCase();
        if (!uid || !name) err("User ID and Name are required.");
        if (db.users.some((u) => u.user_id === uid)) err(`User ID '${uid}' already exists.`);
        const u = { user_id: uid, name, role, password: String(body.password || "pass123") };
        if (role === "STAFF") {
          u.department = String(body.department || "General");
          u.ward_number = String(body.ward_number || "WARD-201");
          u.staff_type = String(body.staff_type || "NURSE").toUpperCase();
          u.personal_pin = String(body.personal_pin || "").trim() || String(Math.floor(1000 + Math.random() * 9000));
        }
        db.users.push(u);
        logEvent(db, "ACCESS", `Created user ${uid} (${name}, ${role}).`, user.user_id);
        saveDB(db);
        return { user: publicUser(u), snapshot: snapshot(db, user) };
      }

      if (path === "/api/settings" && method === "POST") {
        db.skip_robot_transit = Boolean(body.skip_robot_transit);
        logEvent(db, "SETTINGS", `Workflow mode set to: ${db.skip_robot_transit ? "Skip Robot Transit" : "Pharmacy Load Required"}.`, user.user_id);
        saveDB(db);
        return { settings: { skip_robot_transit: db.skip_robot_transit }, snapshot: snapshot(db, user) };
      }

      if (path === "/api/reset" && method === "POST") {
        const fresh = createSeedState();
        fresh.sessions[token] = user.user_id;
        saveDB(fresh);
        return { ok: true, snapshot: snapshot(fresh, user) };
      }

      err(`Unknown API endpoint: ${path}`);
    },
  };
})();
