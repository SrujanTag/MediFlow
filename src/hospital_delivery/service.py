"""Persistent application service and JSON serialization for the web platform."""

from __future__ import annotations

from datetime import datetime
import json
from pathlib import Path
import random
import secrets
import threading
from typing import Any, Dict, List, Optional

from .dispatch import CentralDispatchSystem, DeliveryOrder
from .enums import OrderStatus, RobotStatus
from .inventory import InventoryItem, Medicine
from .robot import HospitalRobot, Location
from .users import Administrator, HospitalStaff, Pharmacist, User


DEFAULT_LOCATIONS: List[Dict[str, Any]] = [
    {"floor": 1, "room_number": "CENTRAL-PHARMACY", "x_coord": 0.0, "y_coord": 0.0, "label": "Central Pharmacy (Floor 1)"},
    {"floor": 2, "room_number": "ICU-204", "x_coord": 25.0, "y_coord": 12.0, "label": "Intensive Care Unit — ICU-204 (Floor 2)"},
    {"floor": 2, "room_number": "WARD-201", "x_coord": 20.0, "y_coord": 10.0, "label": "General Ward — WARD-201 (Floor 2)"},
    {"floor": 3, "room_number": "CARD-302", "x_coord": 32.0, "y_coord": 18.0, "label": "Cardiology — CARD-302 (Floor 3)"},
    {"floor": 1, "room_number": "ER-101", "x_coord": 14.0, "y_coord": 6.0, "label": "Emergency Room — ER-101 (Floor 1)"},
    {"floor": 4, "room_number": "PED-401", "x_coord": 18.0, "y_coord": 22.0, "label": "Pediatrics — PED-401 (Floor 4)"},
]


class HospitalService:
    """Thread-safe service layer backed by the SRS OOP domain model and JSON persistence."""

    def __init__(self, state_file: Optional[Path] = None) -> None:
        self._lock = threading.RLock()
        self.state_file = state_file
        self.users: Dict[str, User] = {}
        self.sessions: Dict[str, str] = {}
        self.locations: Dict[str, Location] = {}
        self.location_labels: Dict[str, str] = {}
        self.dispatch: CentralDispatchSystem = CentralDispatchSystem()
        self.order_meta: Dict[str, Dict[str, Any]] = {}
        self.audit_log: List[Dict[str, Any]] = []
        self.skip_robot_transit: bool = True
        self._order_seq: int = 1001

        if self.state_file is not None and self.state_file.exists():
            try:
                self._load_state()
            except Exception:
                self.reset_demo_data()
        else:
            self.reset_demo_data()

    # ------------------------------------------------------------------
    # Seeding & Persistence
    # ------------------------------------------------------------------

    def reset_demo_data(self) -> None:
        """Reset system state to clean initial hospital demo data."""
        with self._lock:
            self.users = {
                "STF-07": HospitalStaff("STF-07", "Nurse Priya", department="ICU", ward_number="ICU-204", staff_type="NURSE", personal_pin="4821"),
                "STF-01": HospitalStaff("STF-01", "Nurse Rao", department="General Medicine", ward_number="WARD-201", staff_type="NURSE", personal_pin="3104"),
                "STF-12": HospitalStaff("STF-12", "Dr. Kapoor", department="Cardiology", ward_number="CARD-302", staff_type="DOCTOR", personal_pin="7712"),
                "STF-14": HospitalStaff("STF-14", "Dr. Nair", department="Anesthesiology", ward_number="ICU-204", staff_type="DOCTOR", personal_pin="6414"),
                "PHM-02": Pharmacist("PHM-02", "Dr. Mehta"),
                "PHM-01": Pharmacist("PHM-01", "Pharmacist Ali"),
                "ADM-01": Administrator("ADM-01", "Admin Sharma"),
            }
            self.locations = {}
            self.location_labels = {}
            for loc in DEFAULT_LOCATIONS:
                room = loc["room_number"]
                self.locations[room] = Location(loc["floor"], room, loc["x_coord"], loc["y_coord"])
                self.location_labels[room] = loc["label"]

            pharmacy_loc = self.locations["CENTRAL-PHARMACY"]
            self.dispatch = CentralDispatchSystem(pharmacy_location=pharmacy_loc)

            seed_items = [
                InventoryItem(Medicine("MED-101", "Amoxicillin 500mg", "Antibiotic", 20.0), quantity=18, threshold_limit=5),
                InventoryItem(Medicine("MED-102", "Insulin Glargine", "Endocrine", 4.0), quantity=10, threshold_limit=5),
                InventoryItem(Medicine("MED-103", "Epinephrine 1mg/mL", "Emergency", 20.0), quantity=8, threshold_limit=4),
                InventoryItem(Medicine("MED-104", "Ceftriaxone 1g IV", "Antibiotic", 15.0), quantity=14, threshold_limit=6),
                InventoryItem(Medicine("MED-105", "Heparin 5000 IU", "Anticoagulant", 22.0), quantity=7, threshold_limit=5),
                InventoryItem(Medicine("MED-106", "Morphine Sulfate 10mg", "Analgesic (Opioid)", 20.0, doctor_only=True), quantity=12, threshold_limit=4),
                InventoryItem(Medicine("MED-107", "Azithromycin 500mg", "Antibiotic", 20.0), quantity=24, threshold_limit=6),
                InventoryItem(Medicine("MED-108", "Vancomycin 1g IV", "Antibiotic", 4.0), quantity=15, threshold_limit=5),
                InventoryItem(Medicine("MED-109", "Paracetamol 1g IV", "Analgesic", 20.0), quantity=35, threshold_limit=10),
                InventoryItem(Medicine("MED-110", "Ondansetron 4mg", "Antiemetic", 20.0), quantity=28, threshold_limit=8),
                InventoryItem(Medicine("MED-111", "Furosemide 40mg IV", "Cardiovascular", 20.0), quantity=22, threshold_limit=6),
                InventoryItem(Medicine("MED-112", "Metoprolol 5mg IV", "Cardiovascular", 20.0), quantity=16, threshold_limit=5),
                InventoryItem(Medicine("MED-113", "Atropine Sulfate 0.6mg", "Emergency", 20.0), quantity=10, threshold_limit=4),
                InventoryItem(Medicine("MED-114", "Amiodarone 150mg", "Cardiovascular", 22.0), quantity=12, threshold_limit=4),
                InventoryItem(Medicine("MED-115", "Norepinephrine 4mg", "Critical Care", 20.0), quantity=9, threshold_limit=4),
                InventoryItem(Medicine("MED-116", "Dopamine 200mg/5mL", "Critical Care", 20.0), quantity=11, threshold_limit=4),
                InventoryItem(Medicine("MED-117", "Salbutamol Nebulizer 2.5mg", "Respiratory", 20.0), quantity=30, threshold_limit=8),
                InventoryItem(Medicine("MED-118", "Hydrocortisone 100mg", "Corticosteroid", 20.0), quantity=20, threshold_limit=6),
                InventoryItem(Medicine("MED-119", "Pantoprazole 40mg IV", "Gastrointestinal", 20.0), quantity=26, threshold_limit=7),
                InventoryItem(Medicine("MED-120", "Enoxaparin 40mg", "Anticoagulant", 20.0), quantity=14, threshold_limit=5),
                InventoryItem(Medicine("MED-121", "Meropenem 1g IV", "Antibiotic", 20.0), quantity=13, threshold_limit=5),
                InventoryItem(Medicine("MED-122", "Piperacillin-Tazobactam 4.5g", "Antibiotic", 20.0), quantity=16, threshold_limit=5),
                InventoryItem(Medicine("MED-123", "Midazolam 5mg/mL", "Sedative", 20.0, doctor_only=True), quantity=10, threshold_limit=4),
                InventoryItem(Medicine("MED-124", "Propofol 1% 20mL", "Anesthesia", 15.0, doctor_only=True), quantity=14, threshold_limit=5),
                InventoryItem(Medicine("MED-125", "Normal Saline 0.9% 500mL", "IV Fluids", 22.0), quantity=40, threshold_limit=12),
                InventoryItem(Medicine("MED-126", "Potassium Chloride 15% IV", "Electrolyte", 20.0), quantity=18, threshold_limit=6),
                InventoryItem(Medicine("MED-127", "Ketamine 50mg/mL", "Anesthesia", 20.0, doctor_only=True), quantity=10, threshold_limit=4),
                InventoryItem(Medicine("MED-128", "Fentanyl 50mcg/mL", "Anesthesia / Opioid", 20.0, doctor_only=True), quantity=8, threshold_limit=3),
                InventoryItem(Medicine("MED-129", "Bupivacaine 0.5%", "Local Anesthesia", 20.0, doctor_only=True), quantity=14, threshold_limit=4),
                InventoryItem(Medicine("MED-130", "Rocuronium 10mg/mL", "Anesthesia / Paralytic", 4.0, doctor_only=True), quantity=9, threshold_limit=3),
            ]
            for item in seed_items:
                self.dispatch.inventory.add_item(item)

            staging = Location(1, "STAGING", 2.0, 1.0)
            dock = Location(1, "CHARGING-DOCK", 1.0, 4.0)
            self.dispatch.register_robot(HospitalRobot("AMR-01", battery_level=88.0, home_location=staging))
            self.dispatch.register_robot(HospitalRobot("AMR-02", battery_level=74.0, home_location=Location(1, "STAGING-B", 4.0, 1.0)))
            low_robot = HospitalRobot("AMR-03", battery_level=18.0, home_location=dock)
            low_robot.return_to_charging_station()
            self.dispatch.register_robot(low_robot)

            self.order_meta = {}
            self.audit_log = []
            self.skip_robot_transit = True
            self._order_seq = 1001
            self._log_event("SYSTEM", "Hospital delivery platform initialized with demo inventory & fleet.")
            self._save_state()

    def _log_event(self, category: str, message: str, actor: str = "SYSTEM") -> None:
        self.audit_log.insert(
            0,
            {
                "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                "category": category,
                "actor": actor,
                "message": message,
            },
        )
        if len(self.audit_log) > 150:
            self.audit_log = self.audit_log[:150]

    def _save_state(self) -> None:
        if self.state_file is None:
            return
        self.state_file.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "order_seq": self._order_seq,
            "skip_robot_transit": self.skip_robot_transit,
            "sessions": dict(self.sessions),
            "users": [self._serialize_user_raw(u) for u in self.users.values()],
            "inventory": [
                {
                    "medicine_id": it.medicine.medicine_id,
                    "name": it.medicine.name,
                    "category": it.medicine.category,
                    "required_temp": it.medicine.required_temp,
                    "doctor_only": it.medicine.doctor_only,
                    "quantity": it.quantity,
                    "reserved": it.reserved,
                    "threshold_limit": it.threshold_limit,
                }
                for it in self.dispatch.inventory.items
            ],
            "alerts": list(self.dispatch.inventory.alerts),
            "notifications": list(self.dispatch.notifications),
            "robots": [
                {
                    "robot_id": r.robot_id,
                    "battery_level": r.battery_level,
                    "status": r.status.value,
                    "cargo_locked": r.cargo_locked,
                    "expected_pin": r.expected_pin,
                    "expected_staff_id": r.expected_staff_id,
                    "distress_alerts": list(r.distress_alerts),
                    "location": self._serialize_location(r.navigation.current_location),
                    "destination": self._serialize_location(r.navigation.destination),
                }
                for r in self.dispatch.active_robots
            ],
            "orders": [
                {
                    "order_id": o.order_id,
                    "requested_by": o.requested_by.user_id,
                    "medicine_id": o.medicine.medicine_id,
                    "quantity": o.quantity,
                    "destination_room": o.destination.room_number,
                    "status": o.status.value,
                    "verification_pin": o.verification_pin,
                    "assigned_robot_id": o.assigned_robot_id,
                    "timestamp": o.timestamp.isoformat(),
                    "meta": self.order_meta.get(o.order_id, {}),
                }
                for o in self.dispatch.orders
            ],
            "audit_log": self.audit_log,
        }
        tmp_file = self.state_file.with_suffix(".tmp")
        tmp_file.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        tmp_file.replace(self.state_file)

    def _load_state(self) -> None:
        assert self.state_file is not None
        raw = json.loads(self.state_file.read_text(encoding="utf-8"))
        self._order_seq = int(raw.get("order_seq", 1001))
        self.skip_robot_transit = bool(raw.get("skip_robot_transit", True))
        self.sessions = dict(raw.get("sessions", {}))

        self.locations = {}
        self.location_labels = {}
        for loc in DEFAULT_LOCATIONS:
            room = loc["room_number"]
            self.locations[room] = Location(loc["floor"], room, loc["x_coord"], loc["y_coord"])
            self.location_labels[room] = loc["label"]

        self.users = {}
        for u in raw.get("users", []):
            role = u["role"]
            pw = u.get("password", "pass123")
            if role == "STAFF":
                obj: User = HospitalStaff(
                    u["user_id"],
                    u["name"],
                    u.get("department", "General"),
                    u.get("ward_number", "WARD-201"),
                    staff_type=u.get("staff_type", "NURSE"),
                    personal_pin=u.get("personal_pin", "1234"),
                )
                obj._password = pw
            elif role == "PHARMACIST":
                obj = Pharmacist(u["user_id"], u["name"])
                obj._password = pw
            else:
                obj = Administrator(u["user_id"], u["name"], password=pw)
            self.users[obj.user_id] = obj

        self.dispatch = CentralDispatchSystem(pharmacy_location=self.locations["CENTRAL-PHARMACY"])
        for it in raw.get("inventory", []):
            med = Medicine(
                it["medicine_id"],
                it["name"],
                it["category"],
                float(it["required_temp"]),
                doctor_only=bool(it.get("doctor_only", False)),
            )
            inv_item = InventoryItem(med, int(it["quantity"]), int(it["threshold_limit"]))
            inv_item.reserved = int(it.get("reserved", 0))
            self.dispatch.inventory.add_item(inv_item)
        self.dispatch.inventory.alerts = list(raw.get("alerts", []))
        self.dispatch.notifications = list(raw.get("notifications", []))

        for r in raw.get("robots", []):
            loc_data = r.get("location") or {"floor": 1, "room_number": "STAGING", "x_coord": 0.0, "y_coord": 0.0}
            home = Location(int(loc_data["floor"]), loc_data["room_number"], float(loc_data["x_coord"]), float(loc_data["y_coord"]))
            robot = HospitalRobot(r["robot_id"], float(r["battery_level"]), home_location=home)
            robot.status = RobotStatus(r["status"])
            robot.cargo_locked = bool(r.get("cargo_locked", True))
            robot.expected_pin = r.get("expected_pin")
            robot.expected_staff_id = r.get("expected_staff_id")
            robot.distress_alerts = list(r.get("distress_alerts", []))
            dest_data = r.get("destination")
            if dest_data:
                robot.navigation.destination = Location(
                    int(dest_data["floor"]),
                    dest_data["room_number"],
                    float(dest_data["x_coord"]),
                    float(dest_data["y_coord"]),
                )
            self.dispatch.register_robot(robot)

        self.order_meta = {}
        for o in raw.get("orders", []):
            staff = self.users.get(o["requested_by"])
            if not isinstance(staff, HospitalStaff):
                staff = HospitalStaff(o["requested_by"], o["requested_by"], "General", o["destination_room"])
            item = self.dispatch.inventory.find_item(o["medicine_id"])
            med = item.medicine if item else Medicine(o["medicine_id"], o["medicine_id"], "Unknown", 20.0)
            dest = self.locations.get(o["destination_room"], Location(2, o["destination_room"], 20.0, 10.0))
            order = DeliveryOrder(
                order_id=o["order_id"],
                requested_by=staff,
                medicine=med,
                quantity=int(o["quantity"]),
                destination=dest,
                verification_pin=o["verification_pin"],
            )
            order.status = OrderStatus(o["status"])
            order.assigned_robot_id = o.get("assigned_robot_id")
            try:
                order.timestamp = datetime.fromisoformat(o["timestamp"])
            except Exception:
                pass
            self.dispatch.orders.append(order)
            self.order_meta[order.order_id] = o.get("meta", {})

        self.audit_log = list(raw.get("audit_log", []))

    # ------------------------------------------------------------------
    # Auth
    # ------------------------------------------------------------------

    def login(self, user_id: str, password: str) -> Dict[str, Any]:
        with self._lock:
            uid = user_id.strip().upper()
            user = self.users.get(uid)
            if user is None or not user.verify_password(password):
                self._log_event("AUTH", f"Failed login attempt for user '{uid}'.", actor=uid or "UNKNOWN")
                self._save_state()
                raise ValueError("Invalid User ID or password.")
            token = secrets.token_hex(24)
            self.sessions[token] = user.user_id
            self._log_event("AUTH", f"{user.name} ({user.role}) signed in.", actor=user.user_id)
            self._save_state()
            return {"token": token, "user": self._serialize_user_public(user)}

    def logout(self, token: Optional[str]) -> None:
        with self._lock:
            if not token:
                return
            uid = self.sessions.pop(token, None)
            if uid and uid in self.users:
                self.users[uid].logout()
                self._log_event("AUTH", f"{self.users[uid].name} signed out.", actor=uid)
                self._save_state()

    def get_user_for_token(self, token: Optional[str]) -> Optional[User]:
        with self._lock:
            if not token:
                return None
            uid = self.sessions.get(token)
            if not uid:
                return None
            return self.users.get(uid)

    # ------------------------------------------------------------------
    # Orders & Delivery Workflow
    # ------------------------------------------------------------------

    def _generate_otp(self) -> str:
        return f"{random.SystemRandom().randint(1000, 9999)}"

    def _dispatch_pending_orders(self) -> None:
        """Assign any PENDING orders if an eligible robot (>25% battery) becomes IDLE."""
        for order in self.dispatch.orders:
            if order.status != OrderStatus.PENDING:
                continue
            robot = self.dispatch.find_available_robot()
            if robot is None:
                break
            self.dispatch.assign_robot_to_order(robot, order)
            meta = self.order_meta.setdefault(order.order_id, {})
            if self.skip_robot_transit:
                robot.arrive_at_pharmacy()
                robot.lock_cargo_bay()
                robot.start_delivery(order.destination)
                robot.arrive_at_ward()
                meta["pharmacy_loaded"] = True
                self.dispatch.notify_staff_arrival(order.requested_by, order.order_id)
                self._log_event(
                    "DISPATCH",
                    f"Queued order {order.order_id} assigned to {robot.robot_id} and ready for ward OTP verification.",
                )
            else:
                robot.arrive_at_pharmacy()
                meta["pharmacy_loaded"] = False
                self._log_event(
                    "DISPATCH",
                    f"Queued order {order.order_id} assigned to {robot.robot_id}; awaiting pharmacy load.",
                )

    def place_order(
        self,
        actor: User,
        medicine_id: str,
        quantity: int,
        destination_room: str,
        custom_pin: Optional[str] = None,
        staff_id_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        with self._lock:
            # Determine requesting HospitalStaff (Staff orders for themselves; Admin/Pharmacist can place for selected Staff)
            requester: Optional[HospitalStaff] = None
            if isinstance(actor, HospitalStaff):
                requester = actor
            elif actor.role in ("ADMIN", "PHARMACIST") and staff_id_override:
                candidate = self.users.get(staff_id_override.upper())
                if isinstance(candidate, HospitalStaff):
                    requester = candidate
            if requester is None:
                raise PermissionError("Please select a Ward Staff member (or sign in as Ward Staff) to place orders.")

            if quantity <= 0:
                raise ValueError("Quantity must be at least 1.")

            item = self.dispatch.inventory.find_item(medicine_id)
            if item is None:
                raise ValueError(f"Medicine '{medicine_id}' not found.")

            if item.medicine.doctor_only and not requester.is_doctor:
                self._log_event(
                    "SECURITY",
                    f"Blocked restricted order: {requester.name} ({requester.user_id}) attempted to order Doctor-only medication '{item.medicine.name}'.",
                    actor=actor.user_id,
                )
                self._save_state()
                raise PermissionError(
                    f"Authorization required: '{item.medicine.name}' can only be ordered by a Doctor."
                )

            dest = self.locations.get(destination_room)
            if dest is None:
                raise ValueError(f"Destination ward '{destination_room}' not found on hospital floor map.")

            # Every order is locked exclusively to the requesting employee's personal PIN
            pin = requester.personal_pin

            # Check stock first so we give clear feedback before creating an order
            if not self.dispatch.inventory.check_stock_availability(medicine_id, quantity):
                self.dispatch.inventory.trigger_low_stock_alert(medicine_id)
                self._log_event(
                    "INVENTORY",
                    f"Order rejected (Out of Stock): {item.medicine.name} x{quantity} requested by {requester.name} (available={item.available_quantity}).",
                    actor=actor.user_id,
                )
                self._save_state()
                raise ValueError(
                    f"Out of stock for {item.medicine.name}: requested {quantity}, available {item.available_quantity}."
                )

            order_id = f"ORD-{self._order_seq}"
            self._order_seq += 1

            # Reserve items (also fires FR-04 low-stock alert if available drops below threshold)
            prev_alert_count = len(self.dispatch.inventory.alerts)
            reserved_ok = self.dispatch.inventory.reserve_items(medicine_id, quantity)
            if not reserved_ok:
                self._save_state()
                raise ValueError(f"Failed to reserve stock for {item.medicine.name}.")

            order = DeliveryOrder(
                order_id=order_id,
                requested_by=requester,
                medicine=item.medicine,
                quantity=quantity,
                destination=dest,
                verification_pin=pin,
            )
            self.dispatch.orders.append(order)

            if len(self.dispatch.inventory.alerts) > prev_alert_count:
                self._log_event(
                    "ALERT",
                    self.dispatch.inventory.alerts[-1],
                    actor="INVENTORY",
                )

            robot = self.dispatch.find_available_robot()
            if robot is None:
                self.order_meta[order_id] = {
                    "pharmacy_loaded": False,
                    "completed_at": None,
                    "skip_robot_transit": self.skip_robot_transit,
                }
                self._log_event(
                    "ORDER",
                    f"Order {order_id} ({item.medicine.name} x{quantity} -> {dest.room_number}) queued as PENDING (no IDLE robot >25% battery).",
                    actor=actor.user_id,
                )
                self._save_state()
                return self._serialize_order(order)

            self.dispatch.assign_robot_to_order(robot, order)
            if self.skip_robot_transit:
                # Skip physical robot transit simulation: mark arrived & locked so Staff can enter OTP immediately
                robot.arrive_at_pharmacy()
                robot.lock_cargo_bay()
                robot.start_delivery(dest)
                robot.arrive_at_ward()
                self.order_meta[order_id] = {
                    "pharmacy_loaded": True,
                    "completed_at": None,
                    "skip_robot_transit": True,
                }
                self.dispatch.notify_staff_arrival(requester, order_id)
                self._log_event(
                    "ORDER",
                    f"Order {order_id} placed by {requester.name} for {item.medicine.name} x{quantity} -> {dest.room_number}. Assigned {robot.robot_id}; ready for OTP verification.",
                    actor=actor.user_id,
                )
            else:
                robot.arrive_at_pharmacy()
                self.order_meta[order_id] = {
                    "pharmacy_loaded": False,
                    "completed_at": None,
                    "skip_robot_transit": False,
                }
                self._log_event(
                    "ORDER",
                    f"Order {order_id} placed by {requester.name}; {robot.robot_id} at Central Pharmacy awaiting cargo load.",
                    actor=actor.user_id,
                )

            self._save_state()
            return self._serialize_order(order)

    def pharmacy_load_order(self, actor: User, order_id: str) -> Dict[str, Any]:
        with self._lock:
            order = self.dispatch.find_order_by_id(order_id)
            if order is None:
                raise ValueError(f"Order '{order_id}' not found.")
            if order.status in (OrderStatus.DELIVERED, OrderStatus.CANCELLED):
                raise ValueError(f"Order '{order_id}' is already {order.status.value}.")
            if not order.assigned_robot_id:
                robot = self.dispatch.find_available_robot()
                if robot is None:
                    raise ValueError("No eligible IDLE robot (>25% battery) available to dispatch.")
                self.dispatch.assign_robot_to_order(robot, order)
            robot = self.dispatch.find_robot_by_id(order.assigned_robot_id)  # type: ignore[arg-type]
            if robot is None:
                raise ValueError("Assigned robot not found.")

            robot.lock_cargo_bay()
            robot.start_delivery(order.destination)
            robot.arrive_at_ward()
            order.status = OrderStatus.IN_TRANSIT
            meta = self.order_meta.setdefault(order_id, {})
            meta["pharmacy_loaded"] = True
            self.dispatch.notify_staff_arrival(order.requested_by, order_id)
            self._log_event(
                "PHARMACY",
                f"Cargo loaded & dispatched for {order_id} on {robot.robot_id} -> arrived at {order.destination.room_number}.",
                actor=actor.user_id,
            )
            self._save_state()
            return self._serialize_order(order)

    def verify_robot_otp(self, order_id: str, staff_id: str, pin: str) -> Dict[str, Any]:
        with self._lock:
            order = self.dispatch.find_order_by_id(order_id)
            if order is None:
                raise ValueError(f"Order '{order_id}' not found.")
            if order.status == OrderStatus.DELIVERED:
                raise ValueError(f"Order '{order_id}' is already marked DELIVERED.")
            if order.status == OrderStatus.CANCELLED:
                raise ValueError(f"Order '{order_id}' was cancelled.")

            clean_staff = staff_id.strip().upper()
            clean_pin = pin.strip()
            if not clean_staff or not clean_pin:
                raise ValueError("Both Staff ID and OTP/PIN are required for 2-factor unlock.")

            if not order.assigned_robot_id:
                raise ValueError("No robot assigned to this order yet (check fleet availability).")

            robot = self.dispatch.find_robot_by_id(order.assigned_robot_id)
            if robot is None:
                raise ValueError("Assigned robot could not be located.")

            if robot.status != RobotStatus.ARRIVED:
                raise ValueError(
                    f"Cargo bay cannot unlock yet — {robot.robot_id} is currently {robot.status.value}. Load/dispatch order first."
                )

            ok = self.dispatch.complete_delivery(order_id=order_id, staff_id=clean_staff, auth_pin=clean_pin)
            if not ok:
                self._log_event(
                    "SECURITY",
                    f"Rejected 2FA unlock on {robot.robot_id} for {order_id} (entered Staff ID='{clean_staff}'). Cargo remains locked.",
                    actor=clean_staff,
                )
                self._save_state()
                raise ValueError("Invalid Staff ID or OTP/PIN. Cargo bay remains locked.")

            # Deduct modest battery usage per completed delivery so battery guard (<=20% -> CHARGING) is realistic
            robot.battery_level = max(0.0, round(robot.battery_level - 5.0, 1))
            if robot.battery_level <= robot.LOW_BATTERY_THRESHOLD:
                robot.return_to_charging_station()

            meta = self.order_meta.setdefault(order_id, {})
            meta["completed_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            meta["verified_by"] = clean_staff

            self._log_event(
                "DELIVERY",
                f"2FA OTP verified for {order_id} by {clean_staff}. Stock deducted ({order.medicine.name} x{order.quantity}); order DELIVERED.",
                actor=clean_staff,
            )

            # Check if any queued PENDING orders can now be dispatched
            self._dispatch_pending_orders()
            self._save_state()
            return self._serialize_order(order)

    def cancel_order(self, actor: User, order_id: str) -> Dict[str, Any]:
        with self._lock:
            order = self.dispatch.find_order_by_id(order_id)
            if order is None:
                raise ValueError(f"Order '{order_id}' not found.")
            if not self.dispatch.cancel_order(order_id):
                raise ValueError(f"Order '{order_id}' cannot be cancelled (status={order.status.value}).")
            self._log_event(
                "ORDER",
                f"Order {order_id} cancelled; reserved stock ({order.medicine.name} x{order.quantity}) released.",
                actor=actor.user_id,
            )
            self._dispatch_pending_orders()
            self._save_state()
            return self._serialize_order(order)

    # ------------------------------------------------------------------
    # Inventory & Pharmacy
    # ------------------------------------------------------------------

    def restock_medicine(self, actor: User, medicine_id: str, amount: int) -> Dict[str, Any]:
        with self._lock:
            if actor.role not in ("PHARMACIST", "ADMIN"):
                raise PermissionError("Only Pharmacists or Administrators can restock inventory.")
            if amount <= 0:
                raise ValueError("Restock amount must be greater than zero.")
            item = self.dispatch.inventory.find_item(medicine_id)
            if item is None:
                raise ValueError(f"Medicine '{medicine_id}' not found.")

            if item.medicine.doctor_only and not requester.is_doctor:
                self._log_event(
                    "SECURITY",
                    f"Blocked restricted order: {requester.name} ({requester.user_id}) attempted to order Doctor-only medication '{item.medicine.name}'.",
                    actor=actor.user_id,
                )
                self._save_state()
                raise PermissionError(
                    f"Authorization required: '{item.medicine.name}' can only be ordered by a Doctor."
                )
            item.restock(amount)
            self._log_event(
                "INVENTORY",
                f"Restocked {item.medicine.name} ({medicine_id}) +{amount} units -> total={item.quantity}, available={item.available_quantity}.",
                actor=actor.user_id,
            )
            self._save_state()
            return self._serialize_inventory_item(item)

    def add_medicine(
        self,
        actor: User,
        medicine_id: str,
        name: str,
        category: str,
        required_temp: float,
        quantity: int,
        threshold_limit: int,
        doctor_only: bool = False,
    ) -> Dict[str, Any]:
        with self._lock:
            if actor.role not in ("PHARMACIST", "ADMIN"):
                raise PermissionError("Only Pharmacists or Administrators can add medicines.")
            clean_id = medicine_id.strip().upper()
            if not clean_id or not name.strip():
                raise ValueError("Medicine ID and Name are required.")
            if self.dispatch.inventory.find_item(clean_id) is not None:
                raise ValueError(f"Medicine ID '{clean_id}' already exists.")
            if quantity < 0 or threshold_limit < 0:
                raise ValueError("Quantity and threshold must be non-negative.")

            item = InventoryItem(
                Medicine(
                    clean_id,
                    name.strip(),
                    category.strip() or "General",
                    float(required_temp),
                    doctor_only=bool(doctor_only),
                ),
                quantity=int(quantity),
                threshold_limit=int(threshold_limit),
            )
            self.dispatch.inventory.add_item(item)
            if item.is_low_stock():
                self.dispatch.inventory.trigger_low_stock_alert(clean_id)
            self._log_event("INVENTORY", f"Added medicine {clean_id} ({name.strip()}) qty={quantity}.", actor=actor.user_id)
            self._save_state()
            return self._serialize_inventory_item(item)

    # ------------------------------------------------------------------
    # Fleet / Admin / Settings
    # ------------------------------------------------------------------

    def charge_robot(self, actor: User, robot_id: str) -> Dict[str, Any]:
        with self._lock:
            if actor.role not in ("ADMIN", "PHARMACIST"):
                raise PermissionError("Only Administrators or Pharmacists can manage robot charging.")
            robot = self.dispatch.find_robot_by_id(robot_id)
            if robot is None:
                raise ValueError(f"Robot '{robot_id}' not found.")
            if robot.status not in (RobotStatus.IDLE, RobotStatus.CHARGING, RobotStatus.MAINTENANCE):
                raise ValueError(f"Cannot recharge {robot_id} while {robot.status.value}.")
            robot.finish_charging()
            self._log_event("FLEET", f"{robot_id} charged to 100% and returned to IDLE.", actor=actor.user_id)
            self._dispatch_pending_orders()
            self._save_state()
            return self._serialize_robot(robot)

    def set_robot_battery(self, actor: User, robot_id: str, battery_level: float) -> Dict[str, Any]:
        with self._lock:
            if actor.role != "ADMIN":
                raise PermissionError("Only Administrators can adjust simulated battery state.")
            robot = self.dispatch.find_robot_by_id(robot_id)
            if robot is None:
                raise ValueError(f"Robot '{robot_id}' not found.")
            level = max(0.0, min(100.0, float(battery_level)))
            robot.battery_level = level
            if robot.status in (RobotStatus.IDLE, RobotStatus.CHARGING) and level <= robot.LOW_BATTERY_THRESHOLD:
                robot.return_to_charging_station()
            elif robot.status == RobotStatus.CHARGING and level > robot.MIN_DISPATCH_BATTERY:
                robot.status = RobotStatus.IDLE
            self._log_event("FLEET", f"{robot_id} battery updated to {level}% ({robot.status.value}).", actor=actor.user_id)
            self._dispatch_pending_orders()
            self._save_state()
            return self._serialize_robot(robot)

    def toggle_robot_maintenance(self, actor: User, robot_id: str) -> Dict[str, Any]:
        with self._lock:
            if actor.role != "ADMIN":
                raise PermissionError("Only Administrators can manage maintenance state.")
            robot = self.dispatch.find_robot_by_id(robot_id)
            if robot is None:
                raise ValueError(f"Robot '{robot_id}' not found.")
            if robot.status == RobotStatus.MAINTENANCE:
                robot.distress_alerts.clear()
                robot.status = RobotStatus.CHARGING if robot.battery_level <= robot.LOW_BATTERY_THRESHOLD else RobotStatus.IDLE
                self._log_event("FLEET", f"{robot_id} cleared from MAINTENANCE -> {robot.status.value}.", actor=actor.user_id)
                self._dispatch_pending_orders()
            elif robot.status in (RobotStatus.IDLE, RobotStatus.CHARGING):
                robot.status = RobotStatus.MAINTENANCE
                robot.distress_alerts.append(f"Manual maintenance hold placed by {actor.name}")
                self._log_event("FLEET", f"{robot_id} placed into MAINTENANCE.", actor=actor.user_id)
            else:
                raise ValueError(f"Cannot toggle maintenance while {robot_id} has an active delivery ({robot.status.value}).")
            self._save_state()
            return self._serialize_robot(robot)

    def add_user(
        self,
        actor: User,
        user_id: str,
        name: str,
        role: str,
        department: str = "General",
        ward_number: str = "WARD-201",
        password: str = "pass123",
        staff_type: str = "NURSE",
        personal_pin: Optional[str] = None,
    ) -> Dict[str, Any]:
        with self._lock:
            if actor.role != "ADMIN":
                raise PermissionError("Only Administrators can create user accounts.")
            uid = user_id.strip().upper()
            if not uid or not name.strip():
                raise ValueError("User ID and Name are required.")
            if uid in self.users:
                raise ValueError(f"User ID '{uid}' already exists.")
            clean_role = role.strip().upper()
            if clean_role == "STAFF":
                clean_pin = (personal_pin or "").strip() or self._generate_otp()
                if not (clean_pin.isdigit() and 4 <= len(clean_pin) <= 6):
                    raise ValueError("Employee personal PIN must be 4 to 6 digits.")
                u: User = HospitalStaff(
                    uid,
                    name.strip(),
                    department.strip() or "General",
                    ward_number.strip() or "WARD-201",
                    staff_type=staff_type,
                    personal_pin=clean_pin,
                )
                u._password = password or "pass123"
            elif clean_role == "PHARMACIST":
                u = Pharmacist(uid, name.strip())
                u._password = password or "pass123"
            elif clean_role == "ADMIN":
                u = Administrator(uid, name.strip(), password=password or "pass123")
            else:
                raise ValueError("Role must be STAFF, PHARMACIST, or ADMIN.")
            self.users[uid] = u
            self._log_event("ACCESS", f"Created user {uid} ({u.name}, {u.role}).", actor=actor.user_id)
            self._save_state()
            return self._serialize_user_public(u)

    def update_settings(self, actor: User, skip_robot_transit: bool) -> Dict[str, Any]:
        with self._lock:
            self.skip_robot_transit = bool(skip_robot_transit)
            mode_label = "Skip Robot Transit (Instant OTP Ready)" if self.skip_robot_transit else "Pharmacy Load Required"
            self._log_event("SETTINGS", f"Workflow mode set to: {mode_label}.", actor=actor.user_id)
            self._save_state()
            return {"skip_robot_transit": self.skip_robot_transit}

    # ------------------------------------------------------------------
    # State Snapshot & Serialization
    # ------------------------------------------------------------------

    def get_snapshot(self, current_user: User) -> Dict[str, Any]:
        with self._lock:
            return {
                "user": self._serialize_user_public(current_user, include_pin=True),
                "users": [self._serialize_user_public(u, include_pin=False) for u in self.users.values()],
                "locations": [
                    {
                        "floor": loc.floor,
                        "room_number": loc.room_number,
                        "x_coord": loc.x_coord,
                        "y_coord": loc.y_coord,
                        "label": self.location_labels.get(loc.room_number, loc.room_number),
                    }
                    for loc in self.locations.values()
                ],
                "inventory": [self._serialize_inventory_item(it) for it in self.dispatch.inventory.items],
                "alerts": list(reversed(self.dispatch.inventory.alerts[-25:])),
                "orders": [self._serialize_order(o, viewer_id=current_user.user_id) for o in reversed(self.dispatch.orders)],
                "robots": [self._serialize_robot(r) for r in self.dispatch.active_robots],
                "notifications": list(reversed(self.dispatch.notifications[-25:])),
                "audit_log": self.audit_log[:60],
                "settings": {"skip_robot_transit": self.skip_robot_transit},
            }

    @staticmethod
    def _serialize_location(loc: Optional[Location]) -> Optional[Dict[str, Any]]:
        if loc is None:
            return None
        return {
            "floor": loc.floor,
            "room_number": loc.room_number,
            "x_coord": loc.x_coord,
            "y_coord": loc.y_coord,
        }

    @staticmethod
    def _serialize_user_public(user: User, include_pin: bool = False) -> Dict[str, Any]:
        data: Dict[str, Any] = {
            "user_id": user.user_id,
            "name": user.name,
            "role": user.role,
        }
        if isinstance(user, HospitalStaff):
            data["department"] = user.department
            data["ward_number"] = user.ward_number
            data["staff_type"] = user.staff_type
            if include_pin:
                data["personal_pin"] = user.personal_pin
        return data

    @staticmethod
    def _serialize_user_raw(user: User) -> Dict[str, Any]:
        data = HospitalService._serialize_user_public(user, include_pin=True)
        data["password"] = user._password
        return data

    @staticmethod
    def _serialize_inventory_item(item: InventoryItem) -> Dict[str, Any]:
        return {
            "medicine_id": item.medicine.medicine_id,
            "name": item.medicine.name,
            "category": item.medicine.category,
            "required_temp": item.medicine.required_temp,
            "doctor_only": item.medicine.doctor_only,
            "quantity": item.quantity,
            "reserved": item.reserved,
            "available_quantity": item.available_quantity,
            "threshold_limit": item.threshold_limit,
            "is_low_stock": item.is_low_stock(),
        }

    def _serialize_robot(self, robot: HospitalRobot) -> Dict[str, Any]:
        return {
            "robot_id": robot.robot_id,
            "battery_level": robot.battery_level,
            "status": robot.status.value,
            "cargo_locked": robot.cargo_locked,
            "eligible_for_dispatch": robot.is_available_for_dispatch(),
            "current_location": self._serialize_location(robot.navigation.current_location),
            "destination": self._serialize_location(robot.navigation.destination),
            "distress_alerts": list(robot.distress_alerts),
        }

    def _serialize_order(self, order: DeliveryOrder, viewer_id: Optional[str] = None) -> Dict[str, Any]:
        robot = self.dispatch.find_robot_by_id(order.assigned_robot_id) if order.assigned_robot_id else None
        meta = self.order_meta.get(order.order_id, {})
        can_see_pin = viewer_id is None or viewer_id == order.requested_by.user_id
        return {
            "order_id": order.order_id,
            "requested_by_id": order.requested_by.user_id,
            "requested_by_name": order.requested_by.name,
            "department": order.requested_by.department,
            "medicine_id": order.medicine.medicine_id,
            "medicine_name": order.medicine.name,
            "doctor_only": order.medicine.doctor_only,
            "required_temp": order.medicine.required_temp,
            "quantity": order.quantity,
            "destination_room": order.destination.room_number,
            "destination_floor": order.destination.floor,
            "status": order.status.value,
            "verification_pin": order.verification_pin if can_see_pin else None,
            "assigned_robot_id": order.assigned_robot_id,
            "robot_status": robot.status.value if robot else None,
            "cargo_locked": robot.cargo_locked if robot else True,
            "ready_for_otp": bool(robot and robot.status == RobotStatus.ARRIVED and order.status not in (OrderStatus.DELIVERED, OrderStatus.CANCELLED)),
            "pharmacy_loaded": bool(meta.get("pharmacy_loaded", False)),
            "timestamp": order.timestamp.strftime("%Y-%m-%d %H:%M:%S"),
            "completed_at": meta.get("completed_at"),
            "verified_by": meta.get("verified_by"),
        }
