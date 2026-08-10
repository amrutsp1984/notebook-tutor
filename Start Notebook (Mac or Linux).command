#!/bin/bash
# Double-click this file (or run ./start.command) — no typing needed.
cd "$(dirname "$0")/backend" || exit 1
clear
echo "======================================"
echo "        Starting Notebook..."
echo "======================================"
echo ""

if ! command -v node > /dev/null; then
  echo "Node.js isn't installed on this computer, so the app can't run yet."
  echo ""
  echo "Download and install it from: https://nodejs.org"
  echo "(choose the \"LTS\" version, then double-click this file again)"
  read -p "Press Enter to close this window..."
  exit 1
fi

# First-run setup: ask for the Gemini key once instead of making anyone edit a file.
if [ ! -f .env ]; then
  echo "First time setup — this only happens once."
  echo ""
  echo "You need a free Gemini API key from Google."
  echo "Get one here: https://aistudio.google.com/apikey"
  echo ""
  read -p "Paste your Gemini API key here, then press Enter: " GEMINI_KEY
  {
    echo "GEMINI_API_KEY=$GEMINI_KEY"
    echo "PORT=3000"
  } > .env
  echo ""
  echo "Saved. Continuing..."
  echo ""
fi

if [ ! -d node_modules ]; then
  echo "Setting things up (only happens the first time, may take a minute)..."
  npm install --silent
  echo ""
fi

echo "Starting Notebook..."
npm start > /tmp/notebook-server.log 2>&1 &
SERVER_PID=$!

# Wait for the server to actually be ready before opening the browser.
READY=0
for i in $(seq 1 30); do
  if curl -s -o /dev/null http://localhost:3000; then
    READY=1
    break
  fi
  sleep 0.5
done

if [ "$READY" = "1" ]; then
  if command -v open > /dev/null; then
    open "http://localhost:3000"          # macOS
  elif command -v xdg-open > /dev/null; then
    xdg-open "http://localhost:3000"      # Linux
  else
    echo "Open this in your browser: http://localhost:3000"
  fi
  echo ""
  echo "======================================"
  echo " Notebook is running!"
  echo " Keep this window open while it's being used."
  echo " Close this window (or press Ctrl+C) when done."
  echo "======================================"
else
  echo ""
  echo "======================================"
  echo " The server didn't respond in time."
  echo " Here's the last part of its log:"
  echo "--------------------------------------"
  tail -n 20 /tmp/notebook-server.log
  echo "======================================"
fi

trap "kill $SERVER_PID 2>/dev/null" EXIT
wait $SERVER_PID

trap "kill $SERVER_PID 2>/dev/null" EXIT
wait $SERVER_PID
