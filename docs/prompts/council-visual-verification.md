# Prompt: verificação visual do Conselho de Revisão e das superfícies geradas

> Instruções para um agente que deve subir o app, dirigir o navegador, tirar prints, verificar e consertar o que falhar. Copie o bloco abaixo integralmente.

---

## Contexto

Você vai verificar, no app real, a cadeia completa do Conselho de Revisão do Zavorth e das superfícies visuais geradas:

- **Conselho**: a tool `review_council` (vários revisores independentes, um cego, verificação contra o código real, veredito e brief de correção).
- **Superfícies geradas (PrismUI)**: o agente chama `zavorth_show_widget` e o chat do controle monta um iframe com o quadro pronto; cores, motion e prévia progressiva definidos pelo motor.
- **Degradação por canal**: em superficie que não renderiza, a resposta carrega a forma em texto com o motivo.

Repositório: `<caminho do repo>` (Next.js no `src/ai-gateway`, Playwright 1.54 já instalado).

## Tarefa

1. **Suba o app.** Inicie o motor e o gateway até o chat do controle estar acessível; anote a URL e a porta. Se o build falhar, conserte apenas o que impede subir, e registre o que consertou.
2. **Abra o navegador** (Playwright; headless permitido) na URL do chat do controle.
3. **Rode os pedidos abaixo, um por turno, com print antes e depois de cada:**

   | # | Pedido (em português, exatamente assim) | O que deve acontecer |
   |---|---|---|
   | a | `mostra o status do deploy numa tabela` | Um quadro monta no chat (iframe com tabela de dados), com motion reveal-stagger nas linhas; o placeholder aparece antes do final |
   | b | `qual a capital da França?` | Resposta em texto puro, NENHUM quadro |
   | c | `antes de commitar, revisa isso com o conselho` | O conselho roda (vários revisores) e reporta os achados no chat |
   | d | `cria uma peça de tela de faixa de status dos meus deploys` | O agente inspeciona o estado das extensões (`system_config`), propõe um mod com uma declaração `prismTemplates`, você aprova no portão, e depois `usa ela` monta a peça pelo id `mod.<id>.<peça>` |
   | e | Repita o (a) num canal que NÃO renderiza (ex.: telegram) | A resposta carrega a forma em texto com o motivo |

4. **Verifique, por pedido, com print como prova:**
   - O iframe renderiza conteúdo real (não fica em branco).
   - O console do navegador está sem erros (o CSP não bloqueou o conteúdo).
   - O token de motion é honrado; com "movimento reduzido" ligado (opção do sistema/navegador), a animação desaparece.
   - A prévia progressiva vem antes do final, e o final reconcilia (sem quadro duplicado).
   - No canal sem render: a forma em texto chega na resposta, com o motivo.
   - O visual é coerente com a casa: sem emoji, sem elemento fora do padrão.

5. **Se algo falhar:** conserte a menor coisa que faz funcionar, dentro do repo, seguindo as regras da casa (código em inglês, zero dead code, comentários mínimos, teste para a correção, rodar as suítes afetadas, lint). NÃO faça commit.

6. **Relatório final:** o que você viu por pedido, com os prints; o que consertou; o que continua aberto.

## Regras

- Os pedidos vão em português, exatamente como escritos.
- Nunca afirme que um visual renderizou se o print não mostra.
- Nunca falsifique print.
- Arquivos de rascunho apenas no diretório de scratch do repo; apague tudo antes de terminar.
- Se o app não subir por uma dependência quebrada, relate o elo quebrado em vez de contornar por caminho paralelo.
