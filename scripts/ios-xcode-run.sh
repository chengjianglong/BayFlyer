#!/bin/zsh
# Builds, installs and launches the iOS app on a connected device by driving the open Xcode project
# (command-line codesigning can't reach the login keychain). Confirms a new app process started.
# Usage: scripts/ios-xcode-run.sh "<Xcode run destination name>" <device UDID>
#   e.g. scripts/ios-xcode-run.sh "iPad" 00008101-001329C60E9BA01E
NAME="$1"; UDID="$2"
ROOT="${0:A:h:h}"
pids() { xcrun devicectl device info processes --device $UDID 2>/dev/null | grep "App.app/App" | awk '{print $1}'; }
OLD=$(pids)
open "$ROOT/ios/App/App.xcodeproj"
sleep 4
osascript <<OSA
tell application "Xcode"
  set ws to missing value
  repeat with d in workspace documents
    if (path of d as text) contains "BayFlyer/ios/App" then set ws to d
  end repeat
  repeat 60 times
    if loaded of ws then exit repeat
    delay 1
  end repeat
  set dest to missing value
  repeat with r in run destinations of ws
    if name of r is "$NAME" and platform of r is "iphoneos" then set dest to r
  end repeat
  set active run destination of ws to dest
  stop ws
  delay 2
  set res to run ws
  repeat 600 times
    if completed of res then exit repeat
    delay 1
  end repeat
  return (status of res as text) & " " & (error message of res as text)
end tell
OSA
for i in {1..60}; do
  NEW=$(pids)
  if [ -n "$NEW" ] && [ "$NEW" != "$OLD" ]; then echo "launched pid $NEW (was ${OLD:-none})"; exit 0; fi
  sleep 2
done
echo "no new process (old ${OLD:-none}); is the device locked?"
exit 1
