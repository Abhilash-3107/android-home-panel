#!/bin/sh
# Restore everything in remove.txt (or pass specific package names)
cd "$(dirname "$0")"
pkgs="$*"; [ -z "$pkgs" ] && pkgs=$(grep -v '^#' remove.txt | grep .)
for p in $pkgs; do printf '%s: ' "$p"; adb shell cmd package install-existing "$p"; done
