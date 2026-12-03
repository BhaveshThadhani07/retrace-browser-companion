#!/usr/bin/env bash
# Builds the Chrome extension from the shared engine and packages it into public/.
set -e
cd "$(dirname "$0")"
bun build src/background.ts --outfile app/background.js --target browser
bun build src/sidepanel.ts --outfile app/sidepanel.js --target browser
bun build src/content-bridge.ts --outfile app/content-bridge.js --target browser
rm -f ../public/retrace-extension.zip
(cd app && nix run nixpkgs#zip -- -qr ../../public/retrace-extension.zip .)
