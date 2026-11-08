#!/usr/bin/env bash
# Bash 5.3+ can deadlock writing heredoc pipes on macOS before the reader starts.
if [[ ${OSTYPE:-} == darwin* && $BASH != /bin/bash ]] && ((BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 3))); then
  exec /bin/bash "$0" "$@"
fi
set -euo pipefail

SCRIPT_ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ROOT_DIR="${ZAVORTH_LIVE_DOCKER_REPO_ROOT:-$SCRIPT_ROOT_DIR}"
ROOT_DIR="$(cd "$ROOT_DIR" && pwd)"
TRUSTED_HARNESS_DIR="${ZAVORTH_LIVE_DOCKER_TRUSTED_HARNESS_DIR:-$SCRIPT_ROOT_DIR}"
if [[ -z "$TRUSTED_HARNESS_DIR" || ! -d "$TRUSTED_HARNESS_DIR" ]]; then
  echo "ERROR: trusted live Docker harness directory not found: ${TRUSTED_HARNESS_DIR:-<empty>}." >&2
  exit 1
fi
TRUSTED_HARNESS_DIR="$(cd "$TRUSTED_HARNESS_DIR" && pwd)"
source "$TRUSTED_HARNESS_DIR/scripts/lib/live-docker-auth.sh"
IMAGE_NAME="${ZAVORTH_IMAGE:-zavorth:local}"
LIVE_IMAGE_NAME="${ZAVORTH_LIVE_IMAGE:-${IMAGE_NAME}-live}"
PROFILE_FILE="$(zavorth_live_default_profile_file)"
DOCKER_AUTH_PRESTAGED=0
DOCKER_TRUSTED_HARNESS_CONTAINER_DIR="/trusted-harness"
DOCKER_TRUSTED_HARNESS_MOUNT=(-v "$TRUSTED_HARNESS_DIR":"$DOCKER_TRUSTED_HARNESS_CONTAINER_DIR":ro)

LIVE_MAX_MODELS="${ZAVORTH_LIVE_MAX_MODELS:-}"
if [[ -n "$LIVE_MAX_MODELS" && ! "$LIVE_MAX_MODELS" =~ ^\+?[0-9]+$ ]]; then
  echo "invalid ZAVORTH_LIVE_MAX_MODELS: $LIVE_MAX_MODELS" >&2
  exit 2
fi
LIVE_MODEL_TIMEOUT_MS="${ZAVORTH_LIVE_MODEL_TIMEOUT_MS:-}"
if [[ -n "$LIVE_MODEL_TIMEOUT_MS" ]]; then
  LIVE_MODEL_TIMEOUT_MS="$(zavorth_live_read_positive_int_env ZAVORTH_LIVE_MODEL_TIMEOUT_MS "$LIVE_MODEL_TIMEOUT_MS")"
fi
zavorth_live_init_temp_dirs

if zavorth_live_truthy "${ZAVORTH_DOCKER_PROFILE_ENV_ONLY:-}"; then
  CONFIG_DIR="$(mktemp -d)"
  WORKSPACE_DIR="$(mktemp -d)"
  TEMP_DIRS+=("$CONFIG_DIR" "$WORKSPACE_DIR")
  ZAVORTH_DOCKER_AUTH_DIRS=none
else
  CONFIG_DIR="${ZAVORTH_CONFIG_DIR:-$HOME/.zavorth}"
  WORKSPACE_DIR="${ZAVORTH_WORKSPACE_DIR:-$HOME/.zavorth/workspace}"
fi
zavorth_live_init_cache_home_dir
zavorth_live_init_managed_home
zavorth_live_init_profile_mount

zavorth_live_collect_auth_for_providers "${ZAVORTH_LIVE_PROVIDERS:-},${ZAVORTH_LIVE_GATEWAY_PROVIDERS:-}"
zavorth_live_finalize_auth_mounts

read -r -d '' LIVE_TEST_CMD <<'EOF' || true
set -euo pipefail
[ -f "$HOME/.profile" ] && [ -r "$HOME/.profile" ] && source "$HOME/.profile" || true
trusted_scripts_dir="${ZAVORTH_LIVE_DOCKER_SCRIPTS_DIR:-/src/scripts}"
source "$trusted_scripts_dir/lib/live-docker-stage.sh"
mkdir -p "$XDG_CACHE_HOME" "$COREPACK_HOME" "$NPM_CONFIG_CACHE"
chmod 700 "$XDG_CACHE_HOME" "$COREPACK_HOME" "$NPM_CONFIG_CACHE" || true
tmp_dir="$(mktemp -d)"
zavorth_live_stage_mounted_auth
zavorth_live_stage_workspace "$tmp_dir"
cd "$tmp_dir"
zavorth_live_run_staged_script scripts/test-live -- src/agents/models.profiles.live.test.ts
EOF

ZAVORTH_LIVE_DOCKER_REPO_ROOT="$ROOT_DIR" "$TRUSTED_HARNESS_DIR/scripts/test-live-build-docker.sh"
if zavorth_live_uses_managed_bind_dirs; then
  zavorth_live_chown_bind_dirs_for_container_user \
    "$LIVE_IMAGE_NAME" \
    "$DOCKER_USER" \
    "$CACHE_HOME_DIR" \
    "${DOCKER_HOME_DIR:-}"
fi

echo "==> Run live model tests (profile keys)"
echo "==> Target: src/agents/models.profiles.live.test.ts"
echo "==> Profile env only: ${ZAVORTH_DOCKER_PROFILE_ENV_ONLY:-0}"
echo "==> Profile file: $PROFILE_STATUS"
echo "==> External auth dirs: ${AUTH_DIRS_CSV:-none}"
echo "==> External auth files: ${AUTH_FILES_CSV:-none}"
DOCKER_RUN_ARGS=()
zavorth_live_init_docker_run_args DOCKER_RUN_ARGS "${ZAVORTH_LIVE_MODELS_DOCKER_RUN_TIMEOUT:-2100s}"
DOCKER_RUN_ARGS+=(--rm -t \
  -u "$DOCKER_USER" \
  --entrypoint bash \
  -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
  -e HOME=/home/node \
  -e NODE_OPTIONS="$(zavorth_live_container_node_options)" \
  -e ZAVORTH_SKIP_CHANNELS=1 \
  -e ZAVORTH_SUPPRESS_NOTES=1 \
  -e ZAVORTH_DOCKER_AUTH_PRESTAGED="$DOCKER_AUTH_PRESTAGED" \
  -e ZAVORTH_DOCKER_AUTH_DIRS_RESOLVED="$AUTH_DIRS_CSV" \
  -e ZAVORTH_DOCKER_AUTH_FILES_RESOLVED="$AUTH_FILES_CSV" \
  -e ZAVORTH_LIVE_DOCKER_SCRIPTS_DIR="${DOCKER_TRUSTED_HARNESS_CONTAINER_DIR}/scripts" \
  -e ZAVORTH_LIVE_DOCKER_SOURCE_STAGE_MODE="${ZAVORTH_LIVE_DOCKER_SOURCE_STAGE_MODE:-copy}" \
  -e ZAVORTH_LIVE_TEST=1 \
  -e ZAVORTH_LIVE_MODELS="${ZAVORTH_LIVE_MODELS:-modern}" \
  -e ZAVORTH_LIVE_PROVIDERS="${ZAVORTH_LIVE_PROVIDERS:-}" \
  -e ZAVORTH_LIVE_MAX_MODELS="$LIVE_MAX_MODELS" \
  -e ZAVORTH_LIVE_MODEL_TIMEOUT_MS="$LIVE_MODEL_TIMEOUT_MS" \
  -e ZAVORTH_LIVE_REQUIRE_PROFILE_KEYS="${ZAVORTH_LIVE_REQUIRE_PROFILE_KEYS:-}" \
  -e ZAVORTH_LIVE_GATEWAY_MODELS="${ZAVORTH_LIVE_GATEWAY_MODELS:-}" \
  -e ZAVORTH_LIVE_GATEWAY_PROVIDERS="${ZAVORTH_LIVE_GATEWAY_PROVIDERS:-}" \
  -e ZAVORTH_LIVE_GATEWAY_MAX_MODELS="${ZAVORTH_LIVE_GATEWAY_MAX_MODELS:-}" \
  -e ZAVORTH_VITEST_FS_MODULE_CACHE=0)
zavorth_live_append_array DOCKER_RUN_ARGS DOCKER_HOME_MOUNT
zavorth_live_append_array DOCKER_RUN_ARGS DOCKER_TRUSTED_HARNESS_MOUNT
DOCKER_RUN_ARGS+=(\
  -v "$CACHE_HOME_DIR":/home/node/.cache \
  -v "$ROOT_DIR":/src:ro \
  -v "$CONFIG_DIR":/home/node/.zavorth \
  -v "$WORKSPACE_DIR":/home/node/.zavorth/workspace)
zavorth_live_append_array DOCKER_RUN_ARGS EXTERNAL_AUTH_MOUNTS
zavorth_live_append_array DOCKER_RUN_ARGS PROFILE_MOUNT
DOCKER_RUN_ARGS+=(\
  "$LIVE_IMAGE_NAME" \
  -lc "$LIVE_TEST_CMD")
"${DOCKER_RUN_ARGS[@]}"
