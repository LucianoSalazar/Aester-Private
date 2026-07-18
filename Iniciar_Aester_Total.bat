@echo off
setlocal
title AESTER TOTAL CONTROL CENTER

powershell.exe -NoProfile -File "D:\Aester\Aester_Activo\scripts\Iniciar_Aester_Total_ControlCenter.ps1"

if not "%ERRORLEVEL%"=="0" (
  echo.
  echo Aester Total Control Center no se inicio por completo.
  echo Revisa:
  echo D:\Aester\Aester_Activo\logs\startup\startup-summary.log
  echo.
  pause
)

endlocal
