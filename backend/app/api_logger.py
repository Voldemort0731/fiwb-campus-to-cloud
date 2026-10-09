import time
import json
import os
from typing import Any

# Always write to backend/ directory, stable regardless of working directory
LOG_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "api_logs.json")
LOG_FILE = os.path.normpath(LOG_FILE)

def _load_logs():
    if not os.path.exists(LOG_FILE):
        return []
    try:
        with open(LOG_FILE, "r") as f:
            logs = json.load(f)
            return [l for l in logs if l.get("service", "").lower() != "fastapi"]
    except:
        return []

def _save_logs(logs):
    try:
        with open(LOG_FILE, "w") as f:
            json.dump(logs, f)
    except:
        pass

API_LOGS = _load_logs()

def add_log(service: str, method: str, url: str, request_data: Any, response_data: Any, latency_ms: float, status_code: int = 200):
    if service and service.lower() == "fastapi":
        return

    global API_LOGS
    log_entry = {
        "timestamp": time.time(),
        "service": service,
        "method": method,
        "url": url,
        "request": request_data,
        "response": response_data,
        "latency_ms": round(latency_ms, 2),
        "status_code": status_code
    }
    
    API_LOGS = _load_logs()
    API_LOGS.insert(0, log_entry)
    if len(API_LOGS) > 100:
        API_LOGS.pop()

    _save_logs(API_LOGS)


def get_recent_logs():
    return _load_logs()

def clear_logs():
    global API_LOGS
    API_LOGS = []
    _save_logs([])
