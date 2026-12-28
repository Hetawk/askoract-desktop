#!/bin/sh
# Linux: run this file (or mark it "Run as program") to start Acuract.
# Installs missing local dependencies, opens the Spark tunnel, starts the local
# API and the app window. Ctrl+C or closing the terminal stops what it started.
cd "$(dirname "$0")" || exit 1
PATH="$HOME/.cargo/bin:$PATH"
export PATH
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22 is needed. Install it from https://nodejs.org, then try again."
  exit 1
fi
exec node ./run/commands.mjs "$@"
