#!/bin/zsh
# Xcode Cloud: runs after the repository is cloned, before Xcode builds the app.
# The web game (dist/ -> ios/App/App/public) and the Capacitor config are generated files that git
# doesn't track, so build them here, with the Cesium ion token from the workflow's secret
# environment variable VITE_CESIUM_ION_TOKEN (App Store Connect -> Xcode Cloud -> workflow ->
# Environment -> Environment Variables, marked Secret).
set -euo pipefail

cd "$CI_PRIMARY_REPOSITORY_PATH"
echo "BayFlyer ci_post_clone: $(pwd), action ${CI_XCODEBUILD_ACTION:-?}, build ${CI_BUILD_NUMBER:-?}"

if [[ -z "${VITE_CESIUM_ION_TOKEN:-}" ]]; then
  echo "error: VITE_CESIUM_ION_TOKEN isn't set. Add it to this Xcode Cloud workflow as a secret environment variable."
  exit 1
fi

# Node (Xcode Cloud images include Homebrew but not Node).
export HOMEBREW_NO_INSTALL_CLEANUP=1 HOMEBREW_NO_AUTO_UPDATE=1
command -v node >/dev/null || brew install node
node --version

# Dependencies, without the desktop/test tooling downloads the iOS build doesn't need.
export ELECTRON_SKIP_BINARY_DOWNLOAD=1 PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 PUPPETEER_SKIP_DOWNLOAD=1
npm ci --no-audit --no-fund

# Same steps as npm run ios:release: version, build number, production web build, Capacitor sync.
node scripts/sync-version.mjs
BUILD=$(date -u +%Y%m%d%H%M)
sed -i '' -E "s/CURRENT_PROJECT_VERSION = [^;]+;/CURRENT_PROJECT_VERSION = ${BUILD};/g" ios/App/App.xcodeproj/project.pbxproj
echo "Build number ${BUILD}"
npx vite build --mode production
grep -q "$VITE_CESIUM_ION_TOKEN" dist/assets/index-*.js || { echo "error: the Cesium token isn't in the web build"; exit 1; }
npx cap sync ios
echo "BayFlyer ci_post_clone: done"
