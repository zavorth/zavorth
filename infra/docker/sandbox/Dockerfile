# Zavorth delegated-execution sandbox (P7.c 'container-docker' plane).
#
# Build once; the isolation adapters run one-shot containers from it:
#   docker build -t zavorth-sandbox:latest infra/docker/sandbox/
#
# Contract honored by the ContainerDockerIsolationRuntimeAdapter:
#   - the guest command arrives as: sh -c "<command>"
#   - network is disabled by policy when the mount spec demands it
#     (--network none is injected by the adapter, not the image)
#   - /tmp is ephemeral (the adapter mounts a tmpfs with noexec/nosuid)
#   - the workspace, when provided, is mounted read-write at /workspace
#
# Override the image name in data/runtime/execution-engines.json
# ("dockerImage") if you build a different sandbox.
FROM node:22-alpine

RUN apk add --no-cache ca-certificates git curl bash \
    && addgroup -S zavorth \
    && adduser -S -G zavorth zavorth \
    && mkdir -p /workspace \
    && chown -R zavorth:zavorth /workspace

USER zavorth
WORKDIR /workspace

# The adapter always appends: sh -c "<guest command>"
CMD ["sh", "-c", "echo 'zavorth sandbox: no command provided' && exit 64"]
