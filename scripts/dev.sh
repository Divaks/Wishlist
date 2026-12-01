#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

if [[ ! -f .env || ! -f wishlist-web/.env.local ]]; then
    echo 'Set up .env and wishlist-web/.env.local as described in README.md.' >&2
    exit 1
fi

nvm_script="${NVM_DIR:-$HOME/.nvm}/nvm.sh"
if [[ -s "$nvm_script" ]]; then
    # NVM can reference unset variables while selecting Node.
    set +u
    source "$nvm_script" --no-use
    nvm use --silent "$(cat wishlist-web/.nvmrc)"
    set -u
fi

node -e '
const [major, minor, patch] = process.versions.node.split(".").map(Number);
if (major !== 22 || minor < 22 || (minor === 22 && patch < 2)) {
    console.error("Install Node.js 22.22.2 or newer within the Node.js 22 release line.");
    process.exit(1);
}
'

if [[ ! -x couple-wishlist-api/node_modules/.bin/nest || ! -x wishlist-web/node_modules/.bin/vite ]]; then
    echo 'Run npm ci in couple-wishlist-api and wishlist-web first.' >&2
    exit 1
fi

docker compose up -d --wait --wait-timeout 60 postgres

# Give each app its own process group so cleanup also stops its watch processes.
set -m
pids=()
cleanup() {
    for pid in "${pids[@]}"; do
        kill -TERM -- "-$pid" 2>/dev/null || true
    done
    wait || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

run_app() {
    set +m
    local label=$1 directory=$2 script=$3
    npm --prefix "$directory" run "$script" 2>&1 | sed -u "s/^/[$label] /"
}

run_app api couple-wishlist-api start:dev &
pids+=("$!")
run_app web wishlist-web dev &
pids+=("$!")
wait -n
