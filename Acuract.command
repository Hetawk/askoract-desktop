#!/bin/sh
# macOS: double-click to start Acuract (AskOrAct Desktop).
# Installs missing local dependencies, opens the Spark tunnel, starts the local
# API and the app window. Closing this window stops everything it started.
cd "$(dirname "$0")" || exit 1
PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.cargo/bin:$PATH"
export PATH
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22 is needed. Install it from https://nodejs.org, then try again."
  printf "Press Enter to close. "
  read -r _
  exit 1
fi
node ./run/commands.mjs "$@"
code=$?
if [ "$code" -ne 0 ]; then
  echo ""
  echo "Acuract stopped with an error (code $code). Read the lines above."
  printf "Press Enter to close. "
  read -r _
fi
exit "$code"
