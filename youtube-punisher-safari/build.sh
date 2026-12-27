#!/bin/zsh
# Builds the Safari app and opens it once, which registers the extension with Safari.
# To sign with your own certificate: TEAM_ID=XXXXXXXXXX ./build.sh
set -euo pipefail
cd "${0:A:h}"
if [[ -n "${TEAM_ID:-}" ]]; then
  sign=(CODE_SIGN_STYLE=Automatic DEVELOPMENT_TEAM="$TEAM_ID" -allowProvisioningUpdates)
else
  sign=(CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- DEVELOPMENT_TEAM=)
fi
xcodebuild -quiet -project "xcode/YouTube Ad Punisher.xcodeproj" -scheme "YouTube Ad Punisher" \
  -configuration Release -derivedDataPath build/derived "${sign[@]}" build
app="$PWD/build/derived/Build/Products/Release/YouTube Ad Punisher.app"
codesign --verify --deep --strict "$app"
echo "Built $app"
[[ "${1:-}" == --no-open ]] || open "$app"
