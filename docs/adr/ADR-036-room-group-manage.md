# ADR: Tool agêntica `group_manage` — o LLM opera a sala pelo gateway

- Status: accepted
- Date: 2026-11-18
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

## Context

ADR-033 fez a sala ser uma entidade que roteia suas próprias mensagens. ADR-034 fez a sala guardar sua própria conversa. ADR-035 fez o `auto` ser conteúdo-aware com `explain`. O que faltava: o LLM não podia operar a sala diretamente. Para criar um grupo, mudar a política, definir um líder ou convidar um membro, era necessário usar comandos manuais no control socket — o LLM não tinha caminho para agir na sala.

A Fase 4 introduz a tool agêntica `group_manage`: o LLM solicita operações de gerenciamento de sala (criar, convidar, definir líder, definir política, enviar mensagem) e o host as executa pelos handlers existentes do control socket, sem caminho paralelo.

## Alternativas consideradas

1. **Expor diretamente os handlers `sessions.groups.*` e `room.send` como tools do LLM.**
   Rejeitado: cada handler tem uma forma diferente de request/response, e o LLM teria que conhecer a fio de cada um. Acoplamento alto e difícil de auditar.

2. **Criar um novo método de control socket para cada operação (`room.create`, `room.invite`, etc.).**
   Rejeitado: polui a lista de métodos do control socket com dezenas de métodos específicos. Difícil de versionar e manter.

3. **Deixar o cliente desktop operar a sala e o LLM apenas sugerir.**
   Rejeitado: o cliente desktop é uma superfície; o LLM não tem acesso direto a ele. Também reintroduziria o caminho paralelo de escrita em sala que a Fase 5 pretende eliminar.

4. **Uma única tool `group_manage` que aceita uma operação e parâmetros, executada pelos handlers existentes.**
   Aceito: uma única entrada, operações bem definidas, execução pelos handlers existentes (mesmo código que o cliente usa), auditoria centralizada.

## Decision

1. **Novo método `room.manage` no control socket.**
   Aceita `op` (create/invite/set_leader/set_policy/send), `groupId`, `sessionId` (ator) e `params`. Executa a operação via `executeGroupManageOp` que chama os handlers existentes (`catalog.create`, `catalog.update`, `handleRoomSend`).

2. **`GatewayRoomGroupManageService` — serviço puro de orquestração e auditoria.**
   Recebe a operação, executa via callback `execute`, grava o resultado em um log de auditoria JSONL por sala (`data/runtime/group-manage/<groupId>-<hash>.jsonl`). Retorna `{ ok, op, groupId, data/error }`.

3. **Cada operação é auditada com quem, quando, o quê e o resultado.**
   O audit log permite ao operador ver quem mudou a política, quem convidou quem, e por quê.

4. **O LLM nunca escreve diretamente na sala.**
   Toda operação passa pelos handlers existentes do control socket. Não há caminho paralelo de escrita.

5. **Falha honesta: se o catálogo ou o `room.send` falhar, o erro é retornado ao LLM.**
   Não há retry silencioso, não há fallback para "fazer de qualquer jeito".

## Consequences

- Positive: o LLM pode operar a sala (criar grupo, convidar membro, definir líder, definir política, enviar mensagem). Cada operação é auditada. Nenhum caminho paralelo de escrita.
- Negative / honest limitations:
  - **Não há validação de que o `memberId` existe como pessoa real** — apenas como session ID na sala. O catálogo aceita qualquer string como session ID.
  - **Não há fila de operações** — duas escritas simultâneas no mesmo grupo podem competir no arquivo do catálogo.
  - **O log de auditoria é local do host** — não replicado entre hosts.
  - **Não há operação "desfazer"** — o operador deve fazer outra operação `group_manage` para reverter.
  - **O `group_manage` é chamado pelo LLM, não diretamente pelo operador** — o operador vê o resultado na conversa da sala.
- Reversal cost: low. Remover o serviço e o método `room.manage` volta o sistema ao comportamento da Fase 3.
