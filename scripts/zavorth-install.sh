#!/usr/bin/env bash
#==============================================================================
# zavorth-install.sh — Instalador one-command do Zavorth Agent.
#
# Uso:
#   curl -fsSL https://get.zavorth.dev | bash
#   ZAVORTH_CHANNEL=beta curl -fsSL https://get.zavorth.dev | bash
#
# O que faz:
#   1. Detecta SO (Linux/macOS/Windows)
#   2. Detecta se Docker ou Podman estão disponíveis
#   3. Se nenhum engine: oferece rodar no host via CRM LocalJail (sem Docker)
#   4. Se engine disponível: oferece rodar em container
#   5. Inicia o agente Zavorth
#
# Princípios (arquitetura Zavorth):
#   - Zero configuração para o usuário
#   - Docker nunca é obrigatório (escape hatch: LocalJail)
#   - Chat-first: tudo configurável via conversa com a Thea
#   - Segurança: nunca roda como root no container
#
# Código de saída:
#   0  Sucesso
#   1  Erro fatal (ação do usuário necessária)
#   2  Usuário cancelou
#==============================================================================
set -euo pipefail

# ---------------------------------------------------------------------------
# Configuração
# ---------------------------------------------------------------------------
readonly INSTALLER_VERSION="1.0.0"
readonly CONTAINER_IMAGE="zavorth/agent:latest"
readonly CONTAINER_NAME="zavorth-agent"
readonly ZAVORTH_HOME="${ZAVORTH_HOME:-${HOME}/.zavorth}"
readonly INSTALL_METHOD="${ZAVORTH_INSTALL_METHOD:-auto}" # auto | docker | host

# ---------------------------------------------------------------------------
# Helpers de UI
# ---------------------------------------------------------------------------
log_info()  { printf " [zavorth] %s\n" "$*" >&2; }
log_ok()    { printf "   \033[1;32m✓\033[0m %s\n" "$*" >&2; }
log_warn()  { printf "   \033[1;33m⚠\033[0m %s\n" "$*" >&2; }
log_error() { printf "   \033[1;31m✗\033[0m %s\n" "$*" >&2; }

command_exists() {
  command -v "$1" >/dev/null 2>&1
}

detect_os() {
  case "$(uname -s)" in
    Linux*)     echo "linux" ;;
    Darwin*)    echo "macos" ;;
    CYGWIN*|MINGW*|MSYS*) echo "windows" ;;
    *)          echo "unknown" ;;
  esac
}

detect_container_engine() {
  if command_exists docker && docker info >/dev/null 2>&1; then
    echo "docker"
  elif command_exists podman && podman info >/dev/null 2>&1; then
    echo "podman"
  else
    echo ""
  fi
}

is_root() {
  [ "$(id -u)" = "0" ]
}

# ---------------------------------------------------------------------------
# Etapas
# ---------------------------------------------------------------------------

step_welcome() {
  echo
  echo "  ✨  Z A V O R T H  |  I N S T A L L E R  v${INSTALLER_VERSION}  ✨"
  echo "  Local-first intelligence. Governed execution. Clear evidence."
  echo "  ─────────────────────────────────────────────────────────────"
  echo
  log_info "Sistema detectado: $(detect_os)"
}

step_check_requirements() {
  log_info "Verificando pré-requisitos..."

  if ! command_exists node; then
    log_error "Node.js não encontrado. Instale Node.js 18+ e rode novamente."
    log_info "  https://nodejs.org/"
    exit 1
  fi

  local node_version
  node_version="$(node --version 2>/dev/null || echo 'desconhecido')"
  log_ok "Node.js: ${node_version}"

  if ! command_exists npm; then
    log_error "npm não encontrado."
    exit 1
  fi
  local npm_version
  npm_version="$(npm --version 2>/dev/null || echo 'desconhecido')"
  log_ok "npm: ${npm_version}"
}

step_detect_engine() {
  local engine
  engine="$(detect_container_engine)"

  if [ -n "$engine" ]; then
    log_ok "Container engine encontrado: ${engine}"
  else
    log_warn "Nenhum container engine (Docker/Podman) detectado."
    log_info "O Zavorth pode rodar sem Docker usando o CRM LocalJail (sem isolamento de container)."
    echo
    read -r -p "Deseja continuar sem Docker? [s/N] " reply || true
    case "$reply" in
      [sS]|[sS][iM]|[yY]|[yY][eE][sS])
        log_info "Continuando sem container engine (modo LocalJail)."
        ;;
      *)
        log_error "Instalação cancelada pelo usuário."
        exit 2
        ;;
    esac
  fi
}

step_create_home() {
  if [ ! -d "$ZAVORTH_HOME" ]; then
    log_info "Criando diretório do Zavorth: ${ZAVORTH_HOME}"
    mkdir -p "$ZAVORTH_HOME"
  fi
}

step_install_npm() {
  local package_spec="zavorth@latest"

  log_info "Instalando Zavorth via npm (pode levar alguns minutos)..."
  if ! npm install -g "$package_spec" >/dev/null 2>&1; then
    log_error "Falha ao instalar Zavorth via npm."
    log_info "Tente: npm install -g zavorth"
    exit 1
  fi
  log_ok "Zavorth instalado globalmente."
}

step_verify_cli() {
  if ! command_exists zavorth; then
    log_error "Instalação concluída, mas 'zavorth' não está no PATH."
    log_info "Reinicie o terminal ou adicione o diretório global do npm ao PATH."
    exit 1
  fi

  if ! zavorth --help >/dev/null 2>&1; then
    log_error "Verificação do CLI falhou. Rode: zavorth doctor"
    exit 1
  fi
  log_ok "CLI do Zavorth verificada com sucesso."
}

step_run_host() {
  log_info "Iniciando Zavorth no host (modo local)..."
  log_info "Diretório de trabalho: $(pwd)"
  log_info "O CRM escolherá automaticamente o melhor engine disponível."
  echo

  export ZAVORTH_HOME
  exec node src/bootstrap/bootstrapRuntime.js
}

step_run_container() {
  local engine="$1"

  log_info "Construindo/inicando container Zavorth (${engine})..."

  case "$engine" in
    docker)
      if ! docker build -t "$CONTAINER_IMAGE" . >/dev/null 2>&1; then
        log_error "Falha ao construir imagem Docker."
        exit 1
      fi
      docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
      docker run -d \
        --name "$CONTAINER_NAME" \
        --restart unless-stopped \
        -v "${ZAVORTH_HOME}:/home/zavorth/.zavorth:z" \
        -e ZAVORTH_HOME=/home/zavorth/.zavorth \
        "$CONTAINER_IMAGE" >/dev/null 2>&1 || {
          log_error "Falha ao iniciar container Docker."
          exit 1
        }
      ;;
    podman)
      if ! podman build -t "$CONTAINER_IMAGE" . >/dev/null 2>&1; then
        log_error "Falha ao construir imagem Podman."
        exit 1
      fi
      podman rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
      podman run -d \
        --name "$CONTAINER_NAME" \
        --restart unless-stopped \
        -v "${ZAVORTH_HOME}:/home/zavorth/.zavorth:z" \
        -e ZAVORTH_HOME=/home/zavorth/.zavorth \
        "$CONTAINER_IMAGE" >/dev/null 2>&1 || {
          log_error "Falha ao iniciar container Podman."
          exit 1
        }
      ;;
    *)
      log_error "Engine desconhecido: ${engine}"
      exit 1
      ;;
  esac

  log_ok "Zavorth está rodando no container: ${CONTAINER_NAME}"
  log_info "Logs: ${engine} logs -f ${CONTAINER_NAME}"
  log_info "Para parar: ${engine} stop ${CONTAINER_NAME}"
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

main() {
  step_welcome
  step_check_requirements
  step_detect_engine
  step_create_home
  step_install_npm
  step_verify_cli

  local engine
  engine="$(detect_container_engine)"

  if [ -z "$engine" ]; then
    # Sem engine: roda no host
    step_run_host
  else
    # Tem engine: pergunta ao usuário como quer rodar
    echo
    echo "  Como deseja rodar o Zavorth?"
    echo "    1) Em container (${engine}) — isolamento completo, recomendado"
    echo "    2) No host (sem container) — mais simples, sem isolamento de container"
    echo
    read -r -p "Escolha [1/2]: " choice || true
    case "$choice" in
      1|"")
        step_run_container "$engine"
        ;;
      2)
        step_run_host
        ;;
      *)
        log_error "Opção inválida."
        exit 1
        ;;
    esac
  fi
}

main "$@"
