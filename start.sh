#!/bin/bash
# Run this from the project root: ./start.sh
set -e
cd "$(dirname "$0")/backend"

if [ ! -f .env ]; then
  echo "No .env found — creating one from .env.example."
  echo "Edit backend/.env and add your GEMINI_API_KEY before continuing."
  cp .env.example .env
  exit 1
fi

echo "Installing dependencies (first run only, safe to re-run)..."
npm install

echo ""
echo "Starting server. Once you see 'running on port 3000', open:"
echo "  >>> http://localhost:3000 <<<"
echo "in your browser. Do NOT double-click index.html directly."
echo ""
npm start
