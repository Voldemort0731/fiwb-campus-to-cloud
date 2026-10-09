@echo off
echo Starting FIWB Local Environment...

set PYTHON_CMD=python
if exist "backend\venv_312\Scripts\python.exe" (
    set "PYTHON_CMD=venv_312\Scripts\python.exe"
) else if exist "backend\venv\Scripts\python.exe" (
    set "PYTHON_CMD=venv\Scripts\python.exe"
)

:: Start Backend on port 8002
echo Starting Backend...
start "FIWB Backend" cmd /k "cd backend && %PYTHON_CMD% -m uvicorn app.main:app --host 127.0.0.1 --port 8002"

:: Start Frontend on port 3000
echo Starting Frontend...
start "FIWB Frontend" cmd /k "cd frontend && npm run dev"

echo Done. Backend on http://localhost:8002, Frontend on http://localhost:3000
