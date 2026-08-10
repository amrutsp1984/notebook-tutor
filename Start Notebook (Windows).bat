@echo off
title Notebook
cd /d "%~dp0backend"
cls
echo ======================================
echo         Starting Notebook...
echo ======================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo Node.js isn't installed on this computer, so the app can't run yet.
    echo.
    echo Download and install it from: https://nodejs.org
    echo ^(choose the "LTS" version, click through the installer with defaults^)
    echo.
    echo Once installed, double-click this file again.
    pause
    exit /b 1
)

if not exist .env (
    echo First time setup — this only happens once.
    echo.
    echo You need a free Gemini API key from Google.
    echo Get one here: https://aistudio.google.com/apikey
    echo.
    set /p GEMINI_KEY="Paste your Gemini API key here, then press Enter: "
    (
        echo GEMINI_API_KEY=%GEMINI_KEY%
        echo PORT=3000
    ) > .env
    echo.
    echo Saved. Continuing...
    echo.
)

if not exist node_modules (
    echo Setting things up ^(only happens the first time, may take a minute^)...
    call npm install
    echo.
)

echo Starting the Notebook server in a separate window.
echo If anything goes wrong, the error message will be visible there —
echo please keep that window open and check it if this doesn't work.
echo.
start "Notebook Server -- keep this open, close when done" cmd /k "npm start"

echo Waiting for it to be ready (usually a few seconds)...
where curl >nul 2>nul
set HAVE_CURL=1
if errorlevel 1 set HAVE_CURL=0

set READY=0
if "%HAVE_CURL%"=="0" (
    REM curl not available on this system — fall back to a longer fixed wait
    timeout /t 8 /nobreak > nul
    set READY=1
    goto :afterwait
)

for /L %%i in (1,1,30) do (
    curl -s -o nul http://localhost:3000
    if not errorlevel 1 (
        set READY=1
        goto :afterwait
    )
    timeout /t 1 /nobreak > nul
)
:afterwait

if "%READY%"=="1" (
    start "" "http://localhost:3000"
    echo.
    echo ======================================
    echo  Notebook is running!
    echo  A window titled "Notebook Server" is running it in the
    echo  background — keep it open while your child is using it,
    echo  and close it when you're done for the day.
    echo ======================================
) else (
    echo.
    echo ======================================
    echo  The server didn't respond in time.
    echo  Check the "Notebook Server" window that opened — it will
    echo  show a red error message explaining what went wrong.
    echo ======================================
)
echo.
pause
