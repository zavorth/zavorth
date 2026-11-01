#!/usr/bin/env bash
# build-docker.sh — Creates minimal build context and builds Docker image
# Usage: ./scripts/build-docker.sh

set -euo pipefail

readonly SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
readonly BUILD_DIR="${REPO_ROOT}/.docker-build-context"
readonly IMAGE_NAME="${1:-zavorth/agent:latest}"

log_info() { printf " [build] %s\n" "$*" >&2; }
log_ok() { printf "   \033[1;32m✓\033[0m %s\n" "$*" >&2; }
log_error() { printf "   \033[1;31m✗\033[0m %s\n" "$*" >&2; }

cleanup() {
    log_info "Cleaning up build context..."
    rm -rf "${BUILD_DIR}"
}
trap cleanup EXIT

log_info "Creating minimal build context at ${BUILD_DIR}..."
rm -rf "${BUILD_DIR}"
mkdir -p "${BUILD_DIR}"

# Copy only what's needed for the build
log_info "Copying package files..."
cp "${REPO_ROOT}/package.json" "${BUILD_DIR}/"
[[ -f "${REPO_ROOT}/package-lock.json" ]] && cp "${REPO_ROOT}/package-lock.json" "${BUILD_DIR}/"

log_info "Copying source code..."
cp -r "${REPO_ROOT}/src" "${BUILD_DIR}/src"
cp "${REPO_ROOT}/tsconfig.json" "${BUILD_DIR}/"

log_info "Copying Dockerfile..."
cp "${REPO_ROOT}/Dockerfile" "${BUILD_DIR}/"

# Show context size
context_size=$(du -sh "${BUILD_DIR}" | cut -f1)
log_ok "Build context created: ${context_size}"

log_info "Building Docker image: ${IMAGE_NAME}"
docker build -t "${IMAGE_NAME}" "${BUILD_DIR}"

log_ok "Docker image built successfully: ${IMAGE_NAME}"