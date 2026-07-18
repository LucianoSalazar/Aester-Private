@echo off
setlocal
cd /d "%~dp0"

echo Iniciando Aester como aplicacion de escritorio...

if not defined AESTER_OLLAMA_HOST set "AESTER_OLLAMA_HOST=http://127.0.0.1:11434"
if not defined AESTER_MANAGE_OLLAMA set "AESTER_MANAGE_OLLAMA=true"
if not defined AESTER_START_OLLAMA_ON_LAUNCH set "AESTER_START_OLLAMA_ON_LAUNCH=true"
if not defined AESTER_OLLAMA_KEEP_AFTER_CLOSE set "AESTER_OLLAMA_KEEP_AFTER_CLOSE=true"
if not defined AESTER_BRAIN_MODE set "AESTER_BRAIN_MODE=auto"
if not defined AESTER_COUNCIL_MODE set "AESTER_COUNCIL_MODE=false"

set "AESTER_PYTHON="

where python >nul 2>nul
if %ERRORLEVEL%==0 (
  python -c "import PySide6, requests, psutil" >nul 2>nul
  if %ERRORLEVEL%==0 set "AESTER_PYTHON=python"
)

if "%AESTER_PYTHON%"=="" (
  where py >nul 2>nul
  if %ERRORLEVEL%==0 (
    py -3 -c "import PySide6, requests, psutil" >nul 2>nul
    if %ERRORLEVEL%==0 set "AESTER_PYTHON=py -3"
  )
)

if "%AESTER_PYTHON%"=="" (
  echo ERROR: No se encontro un Python con las dependencias de Aester.
  echo Ejecuta:
  echo pip install -r desktop_app\requirements.txt
  pause
  exit /b 1
)

%AESTER_PYTHON% desktop_app\main.py %*

if not %ERRORLEVEL%==0 (
  echo.
  echo Aester se cerro con error. Revisa data\aester\logs\desktop_app.log
  pause
)

endlocal
