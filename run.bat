@echo off
echo ========================================
echo   RVS Placement Backend Startup
echo ========================================

echo.
echo [1/3] Starting MongoDB Service...
net start MongoDB
echo MongoDB started.

echo.
echo [2/3] Starting Backend with PM2...
set PATH=C:\Program Files\nodejs;%PATH%
cd /d D:\placement-folder\rvs_college_placement\backend
C:\Users\Server\AppData\Roaming\npm\pm2.cmd start src/app.js --name "rvs-backend"
echo Backend started on port 5000.

echo.
echo [3/3] Starting Cloudflare Tunnel...
start "Cloudflare Tunnel" C:\cloudflared\cloudflared.exe tunnel --url http://localhost:5000

echo.
echo ========================================
echo   All services started!
echo   API: http://localhost:5000/api/health
echo   Check tunnel URL in the new window.
echo ========================================
pause
