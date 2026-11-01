# Dockerfile — Zavorth Agent Root Container
#
# Builds the Zavorth agent as a single container ("nascido em Docker").
# O agent runtime (Node.js) roda dentro deste container. Todos os containers
# filhos (sparks, browser, desktop sandbox) são gerenciados pelo CRM
# (Container Runtime Manager) através de engines pluggables (Docker, Podman,
# Firecracker, LocalJail, Wasm, RemoteSSH).
#
# Escape hatch: este container é OPCIONAL. O mesmo código roda diretamente
# no host via `npm install -g zavorth` + `zavorth start`. O CRM decide o
# melhor engine em runtime — Docker nunca é obrigatório.
#
# Build:
#   docker build -t zavorth/agent:latest .
#
# Run:
#   docker run -d --name zavorth-agent --restart unless-stopped \
#     -v ~/.zavorth:/home/zavorth/.zavorth:z \
#     -e ZAVORTH_HOME=/home/zavorth/.zavorth \
#     zavorth/agent:latest

# =============================================================================
# RUNTIME STAGE — imagem mínima para produção (roda TypeScript com tsx)
# =============================================================================
FROM node:22-bookworm-slim AS runtime

ENV DEBIAN_FRONTEND=noninteractive
ENV NODE_ENV=production
ENV ZAVORTH_HOME=/home/zavorth/.zavorth
ENV NODE_OPTIONS="--max-old-space-size=4096"

# Instala dependências mínimas do sistema
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    dumb-init \
    && rm -rf /var/lib/apt/lists/*

# Usuário não-root para o agente (princípio do menor privilégio)
RUN groupadd -r zavorth && useradd -r -g zavorth -m -d /home/zavorth zavorth

WORKDIR /home/zavorth

# Copia manifests e instala dependências de produção
COPY package.json package-lock.json* ./
RUN npm ci --only=production --ignore-scripts && npm cache clean --force

# Copia código fonte
COPY src/ ./src/
COPY tsconfig.json ./

# Instala tsx globalmente para rodar TypeScript diretamente
RUN npm install -g tsx

# Usuário não-root é dono da aplicação
RUN chown -R zavorth:zavorth /home/zavorth

USER zavorth

# Health check: o CRM expõe health via ContainerRuntimeManager
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
    CMD node -e "require('./src/bootstrap/bootstrapRuntime.js')" || exit 1

# dumb-init como PID 1 para tratamento correto de sinais
ENTRYPOINT ["/usr/bin/dumb-init", "--"]

# Comando padrão: inicia o runtime do Zavorth com tsx (roda TypeScript direto)
CMD ["tsx", "src/bootstrap/bootstrapRuntime.js"]