@echo off
setlocal
title AESTER TOTAL CONTROL CENTER DEBUG

echo Iniciando Aester Total Control Center en modo DEBUG...
echo.

powershell.exe -NoProfile -File "D:\Aester\Aester_Activo\scripts\Iniciar_Aester_Total_ControlCenter.ps1"

echo.
echo DEBUG finalizado con codigo: %ERRORLEVEL%
echo Logs:
echo D:\Aester\Aester_Activo\logs\startup\startup-summary.log
echo.
pause

endlocal
