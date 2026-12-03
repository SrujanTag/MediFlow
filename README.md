# Autonomous Hospital Delivery Robot & Inventory Tracking System

Software Engineering (CS/SE) academic project implementing an **Autonomous Mobile Robot (AMR)** dispatch and real-time medicine inventory management system.

## Repository Contents

```text
MediFlow/
├── SRS.pdf                         # IEEE-style Software Requirements Specification + UML Diagrams
├── app.py                          # Full-stack web application entrypoint (http://127.0.0.1:8000)
├── main.py                         # End-to-end CLI simulation of the 18-step delivery cycle
├── web/                            # Clinical web UI (HTML, CSS, JS)
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── src/
│   └── hospital_delivery/
│       ├── __init__.py
│       ├── enums.py                # RobotStatus and OrderStatus enumerations
│       ├── users.py                # User, HospitalStaff, Pharmacist, and Administrator classes
│       ├── inventory.py            # Medicine, InventoryItem, and InventoryManager
│       ├── robot.py                # Location, SensorSubsystem, NavigationSystem, HospitalRobot
│       ├── dispatch.py             # DeliveryOrder and CentralDispatchSystem
│       ├── service.py              # Persistent HospitalService, 30-medicine seed, Doctor-only guards
│       └── web_server.py           # Standard-library HTTP + JSON REST API server
└── tests/
    ├── test_delivery_system.py     # Unit & integration tests for FR-01..FR-08 and NFR safety guards
    └── test_web_app.py             # End-to-end HTTP API, OTP, Doctor-only & persistence tests
```

## Prerequisites

- **Python 3.10+** (uses only the Python standard library — no external packages required).

## How to Use

### 1. Run the Complete Web Application
From the repository root:

```bash
python app.py
```

Then open `http://127.0.0.1:8000` in your browser.

Demo accounts (password `pass123`):
- **Ward Nurses:** `STF-07` (Nurse Priya, ICU-204), `STF-01` (Nurse Rao, WARD-201)
- **Doctors (authorized for Anesthesia & Doctor-Only medications):** `STF-12` (Dr. Kapoor, CARD-302), `STF-14` (Dr. Nair, Anesthesiology / ICU-204)
- **Pharmacist:** `PHM-02` (Dr. Mehta), `PHM-01` (Pharmacist Ali)
- **Administrator:** `ADM-01` (Admin Sharma)

Workflow:
1. Sign in as Ward Staff (`FR-01`) and place a medication order (`FR-02`).
2. Real-time stock is validated & reserved (`FR-03`), low-stock alerts trigger if below threshold (`FR-04`), an eligible robot (`> 25%` battery) is assigned (`FR-05`), and the **2FA OTP/PIN** is displayed immediately (skipping physical robot transit by default, or toggleable to require manual Pharmacy loading).
3. Open the **Robot OTP Terminal**, enter `Staff ID + OTP/PIN` on the keypad (`FR-08`) to unlock the cargo bay, atomically deduct stock, and mark the order **DELIVERED**.
4. Use **Pharmacy & Inventory** to inspect low-stock alerts and restock/add medicines, and **Fleet & Admin** for battery guards, user management, and the audit log.

### 2. Run the End-to-End CLI Simulation
From the repository root:

```bash
python main.py
```

This simulates:
1. Staff and Pharmacist authentication (`FR-01`).
2. Medication order creation and real-time inventory reservation (`FR-02`, `FR-03`).
3. Nearest-robot dispatch with battery guard (`> 25%`) (`FR-05`).
4. Pharmacy cargo loading and locking (`FR-08`).
5. Dynamic obstacle detection (`< 0.5 m`) and route recalculation (`FR-06`, `FR-07`).
6. Ward arrival, 2-factor verification (`Staff ID + PIN`), atomic stock deduction, and order completion (`FR-08`).

### 3. Run the Test Suite
Using `unittest` (built-in):

```bash
python -m unittest discover -s tests -v
```

Or with `pytest` (if installed):

```bash
pytest -v
```

## Key Engineering Highlights
- **Safety & Collision Avoidance:** `SensorSubsystem` models 20 Hz polling with `< 0.5 m` obstacle rerouting, `<= 0.3 m` hard-stop detection, and `> 60 s` blocked-corridor escalation to `MAINTENANCE`.
- **2-Factor Cargo Security:** `HospitalRobot.unlock_cargo_bay()` enforces both `Staff ID` and `PIN` verification before unlatching.
- **Battery Guards:** Robots with `battery_level <= 20%` automatically return to `CHARGING` after completing an order; only robots with `battery_level > 25%` are eligible for dispatch.
