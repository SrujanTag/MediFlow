"""End-to-end HTTP API & persistence tests for the Hospital Delivery Web App."""

from __future__ import annotations

import json
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

from hospital_delivery.web_server import create_server


class TestHospitalWebApp(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.state_file = Path(self.tmp_dir.name) / "state.json"
        self.server = create_server(host="127.0.0.1", port=0, state_file=self.state_file)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.tmp_dir.cleanup()

    def _request(self, method: str, path: str, body: dict | None = None, token: str | None = None) -> tuple[int, dict]:
        url = f"http://127.0.0.1:{self.port}{path}"
        headers = {"Content-Type": "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = Request(url, data=data, headers=headers, method=method)
        try:
            with urlopen(req, timeout=5) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except HTTPError as err:
            return err.code, json.loads(err.read().decode("utf-8"))

    def _login(self, user_id: str, password: str = "pass123") -> str:
        status, data = self._request("POST", "/api/auth/login", {"user_id": user_id, "password": password})
        self.assertEqual(status, 200)
        return data["token"]

    def test_static_homepage_and_auth_guard(self) -> None:
        with urlopen(f"http://127.0.0.1:{self.port}/", timeout=5) as resp:
            html = resp.read().decode("utf-8")
            self.assertEqual(resp.status, 200)
            self.assertIn("MediFlow Clinical Dispatch", html)

        status, err = self._request("GET", "/api/state")
        self.assertEqual(status, 401)
        self.assertIn("Authentication required", err["error"])

        status, bad_login = self._request("POST", "/api/auth/login", {"user_id": "STF-07", "password": "wrong"})
        self.assertEqual(status, 400)
        self.assertIn("Invalid", bad_login["error"])

    def test_place_order_show_otp_and_complete_on_robot(self) -> None:
        staff_token = self._login("STF-07")
        pharm_token = self._login("PHM-02")

        # Place order for MED-105 (initial qty=7, threshold=5). Ordering 3 leaves 4 -> triggers low-stock alert!
        status, res = self._request(
            "POST",
            "/api/orders",
            {"medicine_id": "MED-105", "quantity": 3, "destination_room": "ICU-204"},
            token=staff_token,
        )
        self.assertEqual(status, 201)
        order = res["order"]
        self.assertGreaterEqual(len(res["snapshot"]["inventory"]), 30)
        # Bound exclusively to STF-07's personal PIN
        self.assertEqual(order["verification_pin"], "4821")
        self.assertTrue(order["ready_for_otp"])
        self.assertEqual(order["assigned_robot_id"], "AMR-01")

        # Low-stock alert recorded
        self.assertTrue(any("MED-105" in a for a in res["snapshot"]["alerts"]))

        # Different employee (even with their own valid PIN) cannot unlock STF-07's order
        status, wrong_emp = self._request(
            "POST",
            f"/api/orders/{order['order_id']}/verify-otp",
            {"staff_id": "STF-01", "pin": "3104"},
            token=staff_token,
        )
        self.assertEqual(status, 400)
        self.assertIn("Invalid Staff ID or OTP/PIN", wrong_emp["error"])

        # Wrong PIN rejected, stock not deducted
        status, bad = self._request(
            "POST",
            f"/api/orders/{order['order_id']}/verify-otp",
            {"staff_id": "STF-07", "pin": "0000"},
            token=staff_token,
        )
        self.assertEqual(status, 400)
        self.assertIn("Invalid Staff ID or OTP/PIN", bad["error"])

        # Correct Staff ID + OTP unlocks cargo, deducts stock, completes order
        status, done = self._request(
            "POST",
            f"/api/orders/{order['order_id']}/verify-otp",
            {"staff_id": "STF-07", "pin": order["verification_pin"]},
            token=staff_token,
        )
        self.assertEqual(status, 200)
        self.assertEqual(done["order"]["status"], "DELIVERED")
        med105 = next(i for i in done["snapshot"]["inventory"] if i["medicine_id"] == "MED-105")
        self.assertEqual(med105["quantity"], 4)
        self.assertEqual(med105["reserved"], 0)

        # Pharmacist restocks MED-105
        status, restock_res = self._request(
            "POST",
            "/api/inventory/restock",
            {"medicine_id": "MED-105", "amount": 10},
            token=pharm_token,
        )
        self.assertEqual(status, 200)
        self.assertEqual(restock_res["item"]["quantity"], 14)
        self.assertFalse(restock_res["item"]["is_low_stock"])

    def test_doctor_only_anesthesia_restriction(self) -> None:
        nurse_token = self._login("STF-07")
        doctor_token = self._login("STF-14")

        # Nurse cannot order Propofol (MED-124, doctor_only=True)
        status, blocked = self._request(
            "POST",
            "/api/orders",
            {"medicine_id": "MED-124", "quantity": 1, "destination_room": "ICU-204"},
            token=nurse_token,
        )
        self.assertEqual(status, 403)
        self.assertIn("only be ordered by a Doctor", blocked["error"])

        # Doctor CAN order Propofol (MED-124)
        status, allowed = self._request(
            "POST",
            "/api/orders",
            {"medicine_id": "MED-124", "quantity": 1, "destination_room": "ICU-204"},
            token=doctor_token,
        )
        self.assertEqual(status, 201)
        self.assertTrue(allowed["order"]["doctor_only"])
        self.assertTrue(allowed["order"]["ready_for_otp"])

    def test_out_of_stock_cancel_and_manual_pharmacy_mode(self) -> None:
        staff_token = self._login("STF-01")
        pharm_token = self._login("PHM-02")
        admin_token = self._login("ADM-01")

        # Ordering more than stock fails cleanly
        status, oos = self._request(
            "POST",
            "/api/orders",
            {"medicine_id": "MED-102", "quantity": 99, "destination_room": "WARD-201"},
            token=staff_token,
        )
        self.assertEqual(status, 400)
        self.assertIn("Out of stock", oos["error"])

        # Switch to manual pharmacy load mode
        status, _ = self._request("POST", "/api/settings", {"skip_robot_transit": False}, token=admin_token)
        self.assertEqual(status, 200)

        status, res = self._request(
            "POST",
            "/api/orders",
            {"medicine_id": "MED-102", "quantity": 2, "destination_room": "WARD-201"},
            token=staff_token,
        )
        self.assertEqual(status, 201)
        order = res["order"]
        self.assertEqual(order["verification_pin"], "3104")
        self.assertFalse(order["ready_for_otp"])

        # Cannot unlock before pharmacy load
        status, not_ready = self._request(
            "POST",
            f"/api/orders/{order['order_id']}/verify-otp",
            {"staff_id": "STF-01", "pin": "3104"},
            token=staff_token,
        )
        self.assertEqual(status, 400)

        # Pharmacist loads cargo -> becomes ready for OTP
        status, loaded = self._request(
            "POST",
            f"/api/orders/{order['order_id']}/pharmacy-load",
            {},
            token=pharm_token,
        )
        self.assertEqual(status, 200)
        self.assertTrue(loaded["order"]["ready_for_otp"])

        # Cancel releases reserved stock
        status, cancelled = self._request(
            "POST",
            f"/api/orders/{order['order_id']}/cancel",
            {},
            token=staff_token,
        )
        self.assertEqual(status, 200)
        self.assertEqual(cancelled["order"]["status"], "CANCELLED")
        med102 = next(i for i in cancelled["snapshot"]["inventory"] if i["medicine_id"] == "MED-102")
        self.assertEqual(med102["reserved"], 0)
        self.assertEqual(med102["available_quantity"], 10)

    def test_state_persists_across_server_restart(self) -> None:
        staff_token = self._login("STF-07")
        status, res = self._request(
            "POST",
            "/api/orders",
            {"medicine_id": "MED-101", "quantity": 4, "destination_room": "ICU-204"},
            token=staff_token,
        )
        self.assertEqual(status, 201)
        order_id = res["order"]["order_id"]

        # Restart server pointing to same state_file
        self.server.shutdown()
        self.server.server_close()
        self.server = create_server(host="127.0.0.1", port=0, state_file=self.state_file)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

        new_token = self._login("STF-07")
        status, snap = self._request("GET", "/api/state", token=new_token)
        self.assertEqual(status, 200)
        found = next(o for o in snap["orders"] if o["order_id"] == order_id)
        self.assertEqual(found["verification_pin"], "4821")
        self.assertTrue(found["ready_for_otp"])


if __name__ == "__main__":
    unittest.main()
