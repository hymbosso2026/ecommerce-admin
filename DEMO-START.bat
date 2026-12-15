@echo off
cd /d "%~dp0"
echo Demarrage du serveur E-Commerce Admin (base SQLite)...
start "" /b node --no-warnings server.js
timeout /t 2 /nobreak >nul
start "" http://localhost:8080/login.html
echo La page de connexion s'ouvre dans le navigateur.
echo Compte de demo : admin / 123456
pause
