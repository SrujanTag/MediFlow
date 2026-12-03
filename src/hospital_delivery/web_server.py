"""Standard-library HTTP + JSON REST API server for the Hospital Delivery website."""

from __future__ import annotations

from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
from typing import Any, Dict, Optional, Tuple
from urllib.parse import urlparse

from .service import HospitalService
from .users import User


DEFAULT_WEB_DIR = Path(__file__).resolve().parent.parent.parent / "web"


class HospitalHTTPServer(ThreadingHTTPServer):
    """ThreadingHTTPServer carrying shared HospitalService and static web directory."""

    daemon_threads = True

    def __init__(
        self,
        server_address: Tuple[str, int],
        service: HospitalService,
        web_dir: Path = DEFAULT_WEB_DIR,
    ) -> None:
        self.service = service
        self.web_dir = web_dir.resolve()
        super().__init__(server_address, HospitalRequestHandler)


class HospitalRequestHandler(BaseHTTPRequestHandler):
    """Handles static web assets and JSON API routes."""

    server: HospitalHTTPServer  # type: ignore[assignment]

    def log_message(self, format: str, *args: Any) -> None:
        # Suppress noisy default stderr logs during tests unless needed
        pass

    def _send_json(self, status: int, payload: Any) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_file(self, file_path: Path) -> None:
        if not file_path.exists() or not file_path.is_file():
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "File not found."})
            return
        mime, _ = mimetypes.guess_type(str(file_path))
        content = file_path.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", f"{mime or 'application/octet-stream'}; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(content)

    def _read_json_body(self) -> Dict[str, Any]:
        raw_len = self.headers.get("Content-Length")
        if not raw_len:
            return {}
        try:
            length = int(raw_len)
        except ValueError as exc:
            raise ValueError("Invalid Content-Length header.") from exc
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError as exc:
            raise ValueError("Request body must be valid JSON.") from exc
        if not isinstance(data, dict):
            raise ValueError("JSON body must be an object.")
        return data

    def _get_token(self) -> Optional[str]:
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            return auth[7:].strip()
        return None

    def _require_user(self) -> Optional[User]:
        user = self.server.service.get_user_for_token(self._get_token())
        if user is None:
            self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "Authentication required. Please sign in."})
            return None
        return user

    # ------------------------------------------------------------------
    # HTTP Methods
    # ------------------------------------------------------------------

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            self._send_json(HTTPStatus.OK, {"status": "ok"})
            return

        if path == "/api/auth/me":
            user = self._require_user()
            if user is None:
                return
            self._send_json(HTTPStatus.OK, {"user": self.server.service._serialize_user_public(user)})
            return

        if path == "/api/state":
            user = self._require_user()
            if user is None:
                return
            self._send_json(HTTPStatus.OK, self.server.service.get_snapshot(user))
            return

        if path.startswith("/api/"):
            self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown API endpoint: {path}"})
            return

        # Static web files
        rel = "index.html" if path == "/" else path.lstrip("/")
        target = (self.server.web_dir / rel).resolve()
        if not str(target).startswith(str(self.server.web_dir)):
            self._send_json(HTTPStatus.FORBIDDEN, {"error": "Forbidden path."})
            return
        if not target.exists():
            target = self.server.web_dir / "index.html"
        self._send_file(target)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        try:
            body = self._read_json_body()
        except ValueError as exc:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        svc = self.server.service

        try:
            if path == "/api/auth/login":
                res = svc.login(str(body.get("user_id", "")), str(body.get("password", "")))
                self._send_json(HTTPStatus.OK, res)
                return

            if path == "/api/auth/logout":
                svc.logout(self._get_token())
                self._send_json(HTTPStatus.OK, {"ok": True})
                return

            user = self._require_user()
            if user is None:
                return

            if path == "/api/orders":
                order = svc.place_order(
                    actor=user,
                    medicine_id=str(body.get("medicine_id", "")),
                    quantity=int(body.get("quantity", 0)),
                    destination_room=str(body.get("destination_room", "")),
                    staff_id_override=body.get("staff_id"),
                )
                self._send_json(HTTPStatus.CREATED, {"order": order, "snapshot": svc.get_snapshot(user)})
                return

            if path.startswith("/api/orders/") and path.endswith("/pharmacy-load"):
                order_id = path.split("/")[3]
                order = svc.pharmacy_load_order(user, order_id)
                self._send_json(HTTPStatus.OK, {"order": order, "snapshot": svc.get_snapshot(user)})
                return

            if path.startswith("/api/orders/") and path.endswith("/verify-otp"):
                order_id = path.split("/")[3]
                order = svc.verify_robot_otp(
                    order_id=order_id,
                    staff_id=str(body.get("staff_id", "")),
                    pin=str(body.get("pin", "")),
                )
                self._send_json(HTTPStatus.OK, {"order": order, "snapshot": svc.get_snapshot(user)})
                return

            if path.startswith("/api/orders/") and path.endswith("/cancel"):
                order_id = path.split("/")[3]
                order = svc.cancel_order(user, order_id)
                self._send_json(HTTPStatus.OK, {"order": order, "snapshot": svc.get_snapshot(user)})
                return

            if path == "/api/inventory/restock":
                item = svc.restock_medicine(
                    actor=user,
                    medicine_id=str(body.get("medicine_id", "")),
                    amount=int(body.get("amount", 0)),
                )
                self._send_json(HTTPStatus.OK, {"item": item, "snapshot": svc.get_snapshot(user)})
                return

            if path == "/api/inventory/add":
                item = svc.add_medicine(
                    actor=user,
                    medicine_id=str(body.get("medicine_id", "")),
                    name=str(body.get("name", "")),
                    category=str(body.get("category", "General")),
                    required_temp=float(body.get("required_temp", 20.0)),
                    quantity=int(body.get("quantity", 0)),
                    threshold_limit=int(body.get("threshold_limit", 5)),
                    doctor_only=bool(body.get("doctor_only", False)),
                )
                self._send_json(HTTPStatus.CREATED, {"item": item, "snapshot": svc.get_snapshot(user)})
                return

            if path.startswith("/api/robots/") and path.endswith("/charge"):
                robot_id = path.split("/")[3]
                robot = svc.charge_robot(user, robot_id)
                self._send_json(HTTPStatus.OK, {"robot": robot, "snapshot": svc.get_snapshot(user)})
                return

            if path.startswith("/api/robots/") and path.endswith("/battery"):
                robot_id = path.split("/")[3]
                robot = svc.set_robot_battery(user, robot_id, float(body.get("battery_level", 100.0)))
                self._send_json(HTTPStatus.OK, {"robot": robot, "snapshot": svc.get_snapshot(user)})
                return

            if path.startswith("/api/robots/") and path.endswith("/maintenance"):
                robot_id = path.split("/")[3]
                robot = svc.toggle_robot_maintenance(user, robot_id)
                self._send_json(HTTPStatus.OK, {"robot": robot, "snapshot": svc.get_snapshot(user)})
                return

            if path == "/api/users":
                created = svc.add_user(
                    actor=user,
                    user_id=str(body.get("user_id", "")),
                    name=str(body.get("name", "")),
                    role=str(body.get("role", "STAFF")),
                    department=str(body.get("department", "General")),
                    ward_number=str(body.get("ward_number", "WARD-201")),
                    password=str(body.get("password", "pass123")),
                    staff_type=str(body.get("staff_type", "NURSE")),
                    personal_pin=body.get("personal_pin"),
                )
                self._send_json(HTTPStatus.CREATED, {"user": created, "snapshot": svc.get_snapshot(user)})
                return

            if path == "/api/settings":
                settings = svc.update_settings(user, bool(body.get("skip_robot_transit", True)))
                self._send_json(HTTPStatus.OK, {"settings": settings, "snapshot": svc.get_snapshot(user)})
                return

            if path == "/api/reset":
                svc.reset_demo_data()
                self._send_json(HTTPStatus.OK, {"ok": True, "snapshot": svc.get_snapshot(user)})
                return

            self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown API endpoint: {path}"})
        except PermissionError as exc:
            self._send_json(HTTPStatus.FORBIDDEN, {"error": str(exc)})
        except (ValueError, TypeError) as exc:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})


def create_server(
    host: str = "127.0.0.1",
    port: int = 8000,
    state_file: Optional[Path] = None,
    web_dir: Path = DEFAULT_WEB_DIR,
) -> HospitalHTTPServer:
    """Create a configured HospitalHTTPServer instance."""
    service = HospitalService(state_file=state_file)
    return HospitalHTTPServer((host, port), service=service, web_dir=web_dir)
