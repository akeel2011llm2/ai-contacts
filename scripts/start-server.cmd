@echo off
cd /d "C:\Users\PC\.opencode\contacts"
:loop
if not exist "C:\Users\PC\.opencode\contacts\data" mkdir "C:\Users\PC\.opencode\contacts\data"
"C:\Program Files\nodejs\npm.cmd" start -w server >> "C:\Users\PC\.opencode\contacts\data\server.log" 2>&1
ping -n 6 127.0.0.1 >nul
goto loop
