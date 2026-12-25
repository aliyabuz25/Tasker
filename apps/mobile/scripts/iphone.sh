#!/bin/sh
# Builds Tasker and puts it on a connected iPhone: npm run iphone -- <device udid> <team id>
# Signs only with profiles that are on this Mac: nothing is registered with Apple.
# Builds the target directly and leaves the icon catalog out (loose icons are in the app), so no simulator has to be installed.
set -e
cd "$(dirname "$0")/.."
PHONE="${1:?device udid: xcrun devicectl list devices}"
TEAM="${2:?team id}"
OUT="${TMPDIR:-/tmp}/tasker-ios"
npm run --silent web && npx cap sync ios
cd ios/App
xcodebuild -quiet -project App.xcodeproj -target App -sdk iphoneos -configuration Debug SYMROOT="$OUT/out" OBJROOT="$OUT/obj" \
  DEVELOPMENT_TEAM="$TEAM" EXCLUDED_SOURCE_FILE_NAMES=Assets.xcassets ASSETCATALOG_COMPILER_APPICON_NAME= build
xcrun devicectl device install app --device "$PHONE" "$OUT/out/Debug-iphoneos/App.app"
xcrun devicectl device process launch --device "$PHONE" az.octotech.tasker.dev
