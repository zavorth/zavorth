// O núcleo puro da superfície de sala.
//
// A transcrição, a identidade do membro, a menção e o rótulo da política são
// regras puras: o mesmo estado produz sempre a mesma tela. Estes testes
// prendem as decisões que o red team apontou:
//
//   - a transcrição separa "quem recebeu", "quem respondeu" e "quem falhou";
//   - duas entregas não misturam o estado uma da outra (o turno);
//   - a identidade do membro tem uma fonte só;
//   - a menção de sala é só de membro real, e o handle é o session id;
//   - a política aparece como palavra de produto, nunca como valor do fio;
//   - o erro de envio vira chave de catálogo, nunca texto cru do host;
//   - a sala só se diz "vazia" quando o gateway respondeu e ela existe.
import { buildRoomTurns, type RoomTurnMessage, type RoomTurnRouting } from '../../../apps/zavorth-desktop/src/core/gateway/roomTurns';
import { resolveRoomMembers } from '../../../apps/zavorth-desktop/src/core/gateway/roomMembers';
import { buildRoomMentionCandidates } from '../../../apps/zavorth-desktop/src/core/gateway/roomMentions';
import { roomPolicyLabel } from '../../../apps/zavorth-desktop/src/core/gateway/roomPolicyLabel';
import { roomSendFailureKey } from '../../../apps/zavorth-desktop/src/core/gateway/roomSendFailure';
import {
  roomSurfaceHintKey,
  roomSurfaceState,
  roomSurfaceTitleKey,
  type RoomSurfaceInput,
} from '../../../apps/zavorth-desktop/src/core/gateway/roomSurfaceState';
import {
  ROOM_ROUTING_POLICIES,
  roomRuleChange,
  roomRulesAreCoherent,
} from '../../../apps/zavorth-desktop/src/core/gateway/roomRules';
import { GatewayCallError } from '../../../packages/gateway-client-core/src/errors';

function operatorMessage(turnId: string): RoomTurnMessage {
  return {
    id: `msg-user-${turnId}`,
    turnId,
    role: 'user',
    content: 'oi sala',
    timestamp: 1,
    author: null,
  };
}

function memberMessage(turnId: string, sessionId: string): RoomTurnMessage {
  return {
    id: `msg-${turnId}-${sessionId}`,
    turnId,
    role: 'assistant',
    content: `resposta de ${sessionId}`,
    timestamp: 2,
    author: sessionId,
  };
}

function decision(turnId: string, recipients: string[], assignments: { sessionId: string; ok: boolean }[]): RoomTurnRouting {
  return {
    turnId,
    policy: 'everyone',
    recipients,
    assignments,
    at: '2026-11-17T00:00:00.000Z',
  };
}

describe('a transcricao da sala, por turno', () => {
  it('separa quem recebeu, quem respondeu e quem falhou', () => {
    const turns = buildRoomTurns(
      [operatorMessage('t1'), memberMessage('t1', 'sessao-a')],
      [
        decision('t1', ['sessao-a', 'sessao-b'], [
          { sessionId: 'sessao-a', ok: true },
          { sessionId: 'sessao-b', ok: false },
        ]),
      ],
    );

    expect(turns).toHaveLength(1);
    expect(turns[0]?.routing?.recipients).toEqual(['sessao-a', 'sessao-b']);
    expect(turns[0]?.answeredBy).toEqual(['sessao-a']);
    expect(turns[0]?.failedBy).toEqual(['sessao-b']);
  });

  it('nao mistura o estado de uma entrega com o da outra', () => {
    const turns = buildRoomTurns(
      [operatorMessage('t1'), operatorMessage('t2')],
      [decision('t1', ['sessao-a'], [{ sessionId: 'sessao-a', ok: true }])],
    );

    expect(turns).toHaveLength(2);
    expect(turns[0]?.routing?.turnId).toBe('t1');
    expect(turns[1]?.routing).toBeNull();
    expect(turns[1]?.messages.map((message) => message.turnId)).toEqual(['t2']);
  });

  it('mostra a conversa mesmo quando a decisao nao chegou', () => {
    const turns = buildRoomTurns([operatorMessage('t1')], []);

    expect(turns).toHaveLength(1);
    expect(turns[0]?.messages).toHaveLength(1);
    expect(turns[0]?.routing).toBeNull();
  });

  it('nao conta o mesmo membro duas vezes como respondedor', () => {
    const turns = buildRoomTurns(
      [memberMessage('t1', 'sessao-a'), memberMessage('t1', 'sessao-a')],
      [],
    );

    expect(turns[0]?.answeredBy).toEqual(['sessao-a']);
  });
});

describe('a identidade do membro', () => {
  it('prefere o nome da persona ao titulo da sessao', () => {
    const members = resolveRoomMembers({
      memberSessionIds: ['sessao-a'],
      sessions: [{ id: 'sessao-a', title: 'Sessao A', agentId: 'bot-1' }],
      agents: [{ id: 'bot-1', name: 'Ana', role: 'Arquiteta' }],
    });

    expect(members[0]).toEqual({
      sessionId: 'sessao-a',
      displayName: 'Ana',
      agentId: 'bot-1',
      role: 'Arquiteta',
    });
  });

  it('usa o titulo da sessao quando ninguem nomeia o membro', () => {
    const members = resolveRoomMembers({
      memberSessionIds: ['sessao-a'],
      sessions: [{ id: 'sessao-a', title: 'Sessao A' }],
      agents: [],
    });

    expect(members[0]?.displayName).toBe('Sessao A');
    expect(members[0]?.agentId).toBeNull();
    expect(members[0]?.role).toBeNull();
  });

  it('nao inventa nome para membro sem nome', () => {
    const members = resolveRoomMembers({
      memberSessionIds: ['sessao-a'],
      sessions: [{ id: 'sessao-a' }],
      agents: [],
    });

    expect(members[0]?.displayName).toBeNull();
  });

  it('mantem a ordem que o host listei', () => {
    const members = resolveRoomMembers({
      memberSessionIds: ['sessao-b', 'sessao-a'],
      sessions: [],
      agents: [],
    });

    expect(members.map((member) => member.sessionId)).toEqual(['sessao-b', 'sessao-a']);
  });
});

describe('a mencao de sala', () => {
  it('oferece so os membros da sala, com o session id como handle', () => {
    const candidates = buildRoomMentionCandidates([
      { sessionId: 'sessao-a', displayName: 'Ana', agentId: 'bot-1', role: 'Arquiteta' },
      { sessionId: 'sessao-b', displayName: null, agentId: null, role: null },
    ]);

    expect(candidates).toEqual([
      { id: 'sessao-a', handle: 'sessao-a', name: 'Ana', role: 'Arquiteta' },
      { id: 'sessao-b', handle: 'sessao-b', name: 'sessao-b', role: '' },
    ]);
  });
});

describe('a politica da sala', () => {
  it('aparece como palavra de produto, nunca como valor do fio', () => {
    expect(roomPolicyLabel('everyone')).toBe('room.policy.everyone');
    expect(roomPolicyLabel('lead')).toBe('room.policy.lead');
    expect(roomPolicyLabel('auto')).toBe('room.policy.auto');
  });
});

describe('a falha de envio da sala', () => {
  it('traduz o codigo do host em chave de catalogo', () => {
    expect(roomSendFailureKey(new GatewayCallError('not_found', 'room group-123 not found'))).toBe(
      'room.error.notFound',
    );
    expect(roomSendFailureKey(new GatewayCallError('invalid_params', 'Unknown room routing policy'))).toBe(
      'room.error.rejected',
    );
    expect(roomSendFailureKey(new GatewayCallError('internal', 'boom'))).toBe('room.error.failed');
  });

  it('diz que a sala pode ainda estar trabalhando quando o tempo acaba', () => {
    expect(roomSendFailureKey(new Error('request timed out after 60000ms'))).toBe('room.error.timeout');
  });

  it('diz que o gateway nao esta conectado quando o transporte cai', () => {
    expect(roomSendFailureKey(new Error('transport is not connected'))).toBe('room.rules.error.offline');
  });

  it('nunca devolve o texto cru do host', () => {
    const key = roomSendFailureKey(
      new GatewayCallError('internal', 'C:\\Users\\ermys\\.zavorth\\bots\\secret failed'),
    );

    expect(key).toBe('room.error.failed');
    expect(key).not.toContain('C:');
  });
});

describe('o estado honesto da sala', () => {
  const answered: RoomSurfaceInput = {
    connection: 'connected',
    groupsLoading: false,
    groupsLoaded: true,
    groupsFailed: false,
    roomKnown: true,
    hasTurns: false,
    historyLoading: false,
    historyFailed: false,
  };

  it('so se diz vazia quando o gateway respondeu e a sala existe', () => {
    expect(roomSurfaceState(answered)).toBe('empty');
  });

  it('nao se diz vazia enquanto o gateway nao respondeu', () => {
    expect(roomSurfaceState({ ...answered, connection: 'connecting' })).toBe('loading');
    expect(roomSurfaceState({ ...answered, connection: 'reconnecting' })).toBe('loading');
    expect(roomSurfaceState({ ...answered, groupsLoading: true })).toBe('loading');
    expect(roomSurfaceState({ ...answered, groupsLoaded: false })).toBe('loading');
  });

  it('diz que o gateway nao esta conectado', () => {
    expect(roomSurfaceState({ ...answered, connection: 'disconnected' })).toBe('offline');
    expect(roomSurfaceState({ ...answered, connection: 'failed' })).toBe('offline');
  });

  it('diz que a sala nao existe quando o gateway respondeu sem ela', () => {
    expect(roomSurfaceState({ ...answered, roomKnown: false })).toBe('notFound');
  });

  it('nao afirma que a sala sumiu quando a lista de salas falhou', () => {
    expect(
      roomSurfaceState({ ...answered, groupsFailed: true, groupsLoaded: false, roomKnown: false }),
    ).toBe('unavailable');
  });

  it('mostra a conversa quando ela existe, mesmo com o gateway fora', () => {
    expect(roomSurfaceState({ ...answered, hasTurns: true, connection: 'disconnected' })).toBe(
      'conversation',
    );
  });

  it('traduz o estado em chave de catalogo', () => {
    expect(roomSurfaceTitleKey('empty')).toBe('room.empty.title');
    expect(roomSurfaceTitleKey('loading')).toBe('common.loading');
    expect(roomSurfaceTitleKey('offline')).toBe('room.error.offline');
    expect(roomSurfaceTitleKey('unavailable')).toBe('room.error.unavailable');
    expect(roomSurfaceTitleKey('notFound')).toBe('room.error.notFound');
    expect(roomSurfaceTitleKey('conversation')).toBeNull();
    expect(roomSurfaceHintKey('empty')).toBe('room.empty.hint');
    expect(roomSurfaceHintKey('notFound')).toBeNull();
  });

  it('nao se diz vazia enquanto o historico da sala nao chegou', () => {
    expect(roomSurfaceState({ ...answered, historyLoading: true })).toBe('loading');
  });

  it('nao se diz vazia quando o historico da sala nao pode ser lido', () => {
    expect(roomSurfaceState({ ...answered, historyFailed: true })).toBe('unavailable');
  });
});

describe('a resposta que ainda esta sendo escrita', () => {
  it('pertence ao turno que a produziu', () => {
    const turns = buildRoomTurns(
      [operatorMessage('t1')],
      [decision('t1', ['sessao-a'], [])],
      [{ turnId: 't1', sessionId: 'sessao-a', text: 'resposta parcial' }],
    );

    expect(turns).toHaveLength(1);
    expect(turns[0]?.partials).toEqual([
      { turnId: 't1', sessionId: 'sessao-a', text: 'resposta parcial' },
    ]);
  });

  it('desaparece quando a linha completa chega', () => {
    const turns = buildRoomTurns(
      [operatorMessage('t1'), memberMessage('t1', 'sessao-a')],
      [],
      [{ turnId: 't1', sessionId: 'sessao-a', text: 'resposta parcial' }],
    );

    expect(turns[0]?.partials).toEqual([]);
    expect(turns[0]?.messages.map((message) => message.content)).toContain('resposta de sessao-a');
  });

  it('nao aparece em outro turno', () => {
    const turns = buildRoomTurns(
      [operatorMessage('t1'), operatorMessage('t2')],
      [],
      [{ turnId: 't2', sessionId: 'sessao-a', text: 'resposta parcial' }],
    );

    expect(turns[0]?.partials).toEqual([]);
    expect(turns[1]?.partials).toHaveLength(1);
  });

  it('ignora o parcial vazio', () => {
    const turns = buildRoomTurns(
      [operatorMessage('t1')],
      [],
      [{ turnId: 't1', sessionId: 'sessao-a', text: '   ' }],
    );

    expect(turns[0]?.partials).toEqual([]);
  });
});

describe('as regras da sala', () => {
  it('oferece as tres politicas que o host entende', () => {
    expect(ROOM_ROUTING_POLICIES).toEqual(['everyone', 'lead', 'auto']);
  });

  it('muda a politica sem mexer no lider', () => {
    const change = roomRuleChange(
      { routing: 'everyone', leaderSessionId: 'sessao-a' },
      { type: 'policy', policy: 'auto' },
    );

    expect(change).toEqual({ kind: 'update', patch: { routing: 'auto' } });
  });

  it('recusa "so o lider responde" quando a sala nao tem lider', () => {
    const change = roomRuleChange(
      { routing: 'everyone', leaderSessionId: null },
      { type: 'policy', policy: 'lead' },
    );

    expect(change).toEqual({ kind: 'needsLeader' });
  });

  it('recusa tirar o lider de uma sala que so o lider responde', () => {
    const change = roomRuleChange(
      { routing: 'lead', leaderSessionId: 'sessao-a' },
      { type: 'leader', leaderSessionId: null },
    );

    expect(change).toEqual({ kind: 'needsLeader' });
  });

  it('muda o lider sem mexer na politica', () => {
    const change = roomRuleChange(
      { routing: 'lead', leaderSessionId: 'sessao-a' },
      { type: 'leader', leaderSessionId: 'sessao-b' },
    );

    expect(change).toEqual({ kind: 'update', patch: { leaderSessionId: 'sessao-b' } });
  });

  it('sabe quando a sala pode ser roteada', () => {
    expect(roomRulesAreCoherent({ routing: 'everyone', leaderSessionId: null })).toBe(true);
    expect(roomRulesAreCoherent({ routing: 'auto', leaderSessionId: null })).toBe(true);
    expect(roomRulesAreCoherent({ routing: 'lead', leaderSessionId: 'sessao-a' })).toBe(true);
    expect(roomRulesAreCoherent({ routing: 'lead', leaderSessionId: null })).toBe(false);
  });
});
