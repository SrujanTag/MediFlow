"""Web application entrypoint for the Hospital Medication Delivery & Inventory System."""

from __future__ import annotations

import argparse
from pathlib import Path
import sys

BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR / "src"))

from hospital_delivery.web_server import create_server


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the Hospital Delivery & Inventory Web App")
    parser.add_argument("--host", default="127.0.0.1", help="Host interface to bind (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8000, help="Port to listen on (default: 8000)")
    args = parser.parse_args()

    state_file = BASE_DIR / "data" / "hospital_state.json"
    server = create_server(host=args.host, port=args.port, state_file=state_file)
    print(f"Hospital Medication Delivery System running at http://{args.host}:{args.port}")
    print("Demo accounts (password: pass123): STF-07 (Staff), PHM-02 (Pharmacist), ADM-01 (Admin)")
    print("Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.shutdown()


if __name__ == "__main__":
    main()
