# ADR-001: Instalador Windows NSIS unificado para Zavorth CLI + Desktop

## Título
Instalador Windows NSIS unificado que empacota o binário standalone CLI (`dist-standalone/`) e o app Desktop Electron (`apps/zavorth-desktop/dist/`), registrando `zavorth` no PATH do sistema e criando atalho no Iniciar Menu.

## Contexto e problema
O Zavorth já possui:
- Binário standalone CLI funcional em `dist-standalone/` (Fase 0 concluída): `zavorth.exe`, `zavorth-bundle.cjs`, `native/better_sqlite3.node`, launchers (`zavorth.cmd`, `zavorth`), `release-manifest.json`.
- App Desktop Electron já buildado em `apps/zavorth-desktop/dist/`.
- Scripts de install (`install.ps1`, `install-zavorth.ps1`) que instalam via npm global, mas **não** adicionam ao PATH do sistema, **não** criam atalho no Iniciar Menu, **não** empacotam o Desktop, e **não** geram um instalador offline (precisam de conexão para `npm install -g`).

Falta um instalador Windows de verdade (`.exe` via NSIS) que o usuário final possa baixar, duplo-clique, instalar, e usar `zavorth` no terminal e `zavorth desktop` na área de trabalho sem qualquer configuração manual.

## Alternativas consideradas (mínimo 2)

| Alternativa | Prós | Contras |
|-------------|------|---------|
| **A. NSIS script (.nsi) + makensis** | Instalador `.exe` nativo Windows, desinstalador limpo, atalho no Iniciar Menu, PATH do sistema, ícone, EULA opcional. Padrão da indústria para Windows. | Requer `makensis` instalado na máquina de build. Sem code signing, SmartScreen avisa "Desconhecido" (aceito pelo usuário). |
| **B. Zip portável + script PowerShell** | Sem dependência de NSIS. Simples de gerar. | Não é "instalador" de verdade: não adiciona PATH automaticamente, não cria atalho, não tem desinstalador. Usuário precisa extrair manualmente. |
| **C. electron-builder (já configurado no desktop)** | Já gera NSIS/MSI para o desktop. | Só empacota o desktop, não o CLI standalone. Não adiciona `zavorth` ao PATH. Requer electron-builder instalado (não está). |

## Decisão tomada
**Alternativa A (NSIS .nsi)** como instalador principal, com **Alternativa B (zip portável)** como fallback quando `makensis` não estiver disponível na máquina de build.

Justificativa: o usuário pediu "instalador NSIS" explicitamente. O .nsi é o artefato de build; o script PowerShell (`scripts/build-installer.ps1`) executa `makensis` se disponível, senão gera um zip portável com instruções de instalação manual.

## Consequências

### Positivas
- Instalador `.exe` real para Windows (`Zavorth-Setup-<version>.exe`).
- CLI + Desktop instalados juntos em `Program Files\Zavorth\`.
- `zavorth` adicionado ao PATH do sistema (usuário e/ou máquina).
- Atalho "Zavorth" no Iniciar Menu.
- Desinstalador limpo (remove arquivos, PATH, atalho).
- `release-manifest.json` com SHA256 para verificação de integridade.

### Negativas
- Sem code signing (usuário descartou por agora): SmartScreen do Windows pode exibir "Windows protegeu seu PC" na primeira execução. Usuário precisa clicar "Mais informações" → "Executar mesmo assim".
- Requer `makensis` para gerar o `.exe`; sem ele, o fallback é zip portável.

## Custo de reversão
Baixo. O .nsi é um arquivo de texto; se precisar trocar de instalador (ex: Inno Setup, Wix), basta reescrever o script. O binário standalone continua funcionando independentemente do instalador.

## Data e autor
2026-11-11 — Agente de implementação (OpenCode)

---

## Perguntas de Desafio (respondidas)

1. **Problema real:** usuário quer instalar o Zavorth no Windows com um clique, ter `zavorth` no terminal e o desktop na área de trabalho, sem configurar PATH ou extrair arquivos manualmente. Sim, é o que ele precisa.
2. **Não aceitei sem questionar:** verifiquei que `install.ps1` já existe mas não é um instalador de verdade (npm global, sem PATH, sem atalho, sem desktop).
3. **Complexidade necessária:** não é prematura — é um requisito de distribuição de produção.
4. **Caso leve:** usuário duplo-clica no `.exe`, instala, digita `zavorth --help` no terminal. ✅
5. **Caso médio:** usuário instala, roda `zavorth setup`, `zavorth desktop`, `zavorth doctor`. Em construção.
6. **Caso extremo:** instalação em máquina sem internet, múltiplas versões, desinstalação e reinstalação. O NSIS trata isso (desinstalador, overwrite).
7. **Carga 10x/100x:** não se aplica — é um instalador local, não um serviço.
8. **Componente crítico indisponível:** se `makensis` não estiver disponível, o fallback é zip portável (não quebra o fluxo).
9. **Entrada malformada:** o instalador não recebe entrada do usuário além de escolher pasta de instalação.
10. **Concorrência:** NSIS trava o instalador; não há concorrência de instalação.

## Princípios das skills aplicados

- **@arquiteto:** ADR registrado; arquitetura agnóstica (o instalador é apenas um empacotador; o binário e o desktop são independentes); simples por fora (duplo-clique e usar), complexo por dentro (NSIS, PATH, atalho, desinstalador); sem fallback rígido (zip portável como alternativa honesta, não como disfarce).
- **@clean-code:** código em inglês, sem dead code, single responsibility (o .nsi só instala; o .ps1 só orquestra).
- **@codigo-limpo:** nomes descritivos (`Zavorth-Setup`, `build-installer`), funções curtas no .ps1, DRY (reutiliza `dist-standalone` já construído).
- **@ub-mode:** primeiro faz funcionar (criar .nsi e testar), depois faz certo (adicionar verificação, desinstalador), pratica (log de ações, commit atômico).
