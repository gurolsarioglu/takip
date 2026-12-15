@echo off
cd /d "%~dp0"
where pythonw >nul 2>&1
if not errorlevel 1 (
    start "" pythonw "%~dp0hls_indirici.py"
    exit /b 0
)
python "%~dp0hls_indirici.py"
if errorlevel 1 pause
