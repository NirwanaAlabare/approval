@echo off
rem ============================================================================================
rem  remove-service.bat - hentikan dan lepas Windows service "ApprovalApp" yang dipasang deploy.bat.
rem  Folder release (program, halaman, log) tidak dihapus; hapus manual kalau sudah tidak perlu.
rem ============================================================================================
setlocal
set "SERVICE=ApprovalApp"

net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

sc query %SERVICE% >nul 2>&1
if errorlevel 1 (
  echo Service %SERVICE% tidak terpasang.
  goto done
)
sc stop %SERVICE% >nul 2>&1
for /l %%i in (1,1,30) do (
  sc query %SERVICE% | find "STOPPED" >nul && goto delete
  timeout /t 1 /nobreak >nul
)
:delete
sc delete %SERVICE%
netsh advfirewall firewall delete rule name="Approval App" >nul 2>&1
echo Service %SERVICE% sudah dilepas.

:done
pause
