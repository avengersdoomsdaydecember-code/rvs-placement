# RVS Placement Backend - How to Run

## Prerequisites (One-time setup)
- Node.js: `C:\Program Files\nodejs\`
- PM2: `C:\Users\Server\AppData\Roaming\npm\pm2.cmd`
- MongoDB 9.0 Service: Running as Windows Service
- Cloudflared: `C:\cloudflared\cloudflared.exe`

---

## Step 1: Start MongoDB Service
```cmd
net start MongoDB
```
Check status:
```cmd
sc query MongoDB
```

---

## Step 2: Start Backend with PM2
```cmd
cd D:\placement-folder\rvs_college_placement\backend
set PATH=C:\Program Files\nodejs;%PATH%
C:\Users\Server\AppData\Roaming\npm\pm2.cmd start src/app.js --name "rvs-backend"
```

If already running, restart it:
```cmd
C:\Users\Server\AppData\Roaming\npm\pm2.cmd restart rvs-backend
```

---

## Step 3: Start Cloudflare Tunnel
Open a new CMD window and run:
```cmd
C:\cloudflared\cloudflared.exe tunnel --url http://localhost:5000
```
Copy the URL it gives (example):
```
https://helen-thy-mph-senator.trycloudflare.com
```

---

## Step 4: Check Everything is Working

### Check PM2 process list:
```cmd
C:\Users\Server\AppData\Roaming\npm\pm2.cmd list
```

### Check backend logs:
```cmd
C:\Users\Server\AppData\Roaming\npm\pm2.cmd logs rvs-backend --lines 20 --nostream
```

### Check health endpoint:
```
http://localhost:5000/api/health
```
Or via tunnel:
```
https://<your-tunnel-url>/api/health
```

---

## Stop Everything

### Stop backend:
```cmd
C:\Users\Server\AppData\Roaming\npm\pm2.cmd stop rvs-backend
```

### Stop MongoDB:
```cmd
net stop MongoDB
```

---

## All-in-One Run Script
Save this as `run.bat` and double-click it:
```bat
@echo off
echo Starting MongoDB...
net start MongoDB

echo Starting Backend...
set PATH=C:\Program Files\nodejs;%PATH%
cd D:\placement-folder\rvs_college_placement\backend
C:\Users\Server\AppData\Roaming\npm\pm2.cmd start src/app.js --name "rvs-backend"

echo Starting Cloudflare Tunnel...
start "Cloudflare Tunnel" C:\cloudflared\cloudflared.exe tunnel --url http://localhost:5000

echo Done! Check tunnel URL in the new window.
pause
```

---

## Current Status
- Backend Port: **5000**
- API Base: **http://localhost:5000/api**
- MongoDB: **localhost:27017**
- DB Name: **placement**
