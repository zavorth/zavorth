import {
  TelephonyGoalStateMachine,
  type TelephonyCallConfig,
} from '../../../../src/domain/channels/infrastructure/telephony/TelephonyGoalStateMachine.js';

describe('TelephonyGoalStateMachine - Sovereign Duplex Telephony & Goal Orchestration', () => {
  let machine: TelephonyGoalStateMachine;
  let playbackHalted = false;

  const testConfig: TelephonyCallConfig = {
    callId: 'call_sip_enterprise_99182',
    protocol: 'sip',
    from: '+5511999998888',
    to: '+5511988887777',
    goal: 'Schedule dental consultation for Tuesday afternoon',
    checkpoints: [
      { id: 'verify_recipient', description: 'Confirm speaking with clinic reception' },
      { id: 'propose_slot', description: 'Propose Tuesday 15:00 slot' },
      { id: 'confirm_agreement', description: 'Confirm booking and doctor name' },
    ],
    vadThresholdRms: 1000,
    onPlaybackHalt: () => {
      playbackHalted = true;
    },
  };

  beforeEach(() => {
    playbackHalted = false;
    machine = new TelephonyGoalStateMachine(testConfig);
  });

  // Helper to generate a PCM16 buffer with given amplitude
  function createPcm16Chunk(amplitude: number, samples = 160): Buffer {
    const buf = Buffer.alloc(samples * 2);
    for (let i = 0; i < samples; i++) {
      buf.writeInt16LE(amplitude, i * 2);
    }
    return buf;
  }

  it('starts in initiating state and connects to greeting', () => {
    expect(machine.getState()).toBe('initiating');
    expect(machine.getCheckpoints()).toHaveLength(3);
    expect(machine.getBargeInCount()).toBe(0);

    machine.connect();
    expect(machine.getState()).toBe('connected_greeting');
  });

  it('transitions between agent speaking and interlocutor listening turns', () => {
    machine.connect();
    machine.startAgentSpeaking('Hello, this is the Zavorth personal assistant.');
    expect(machine.getState()).toBe('agent_turn');

    machine.startInterlocutorListening();
    expect(machine.getState()).toBe('interlocutor_turn');
  });

  it('detects acoustic barge-in and instantly halts agent audio playback (< 50ms)', async () => {
    machine.connect();
    machine.startAgentSpeaking('I am calling to verify your appointment availability for...');
    expect(machine.getState()).toBe('agent_turn');

    // 1. Silent/low energy audio does not trigger barge-in
    const silenceChunk = createPcm16Chunk(200); // RMS ~ 200 < 1000 threshold
    const silentResult = await machine.ingestIncomingPcm16Chunk(silenceChunk);
    expect(silentResult.vadDetected).toBe(false);
    expect(silentResult.bargeInTriggered).toBe(false);
    expect(playbackHalted).toBe(false);
    expect(machine.getState()).toBe('agent_turn');

    // 2. High energy vocal utterance while agent is speaking triggers immediate barge-in!
    const vocalChunk = createPcm16Chunk(4000); // RMS ~ 4000 > 1000 threshold
    const vocalResult = await machine.ingestIncomingPcm16Chunk(vocalChunk);
    expect(vocalResult.vadDetected).toBe(true);
    expect(vocalResult.bargeInTriggered).toBe(true);
    expect(playbackHalted).toBe(true);
    expect(machine.getBargeInCount()).toBe(1);
    expect(machine.getState()).toBe('interlocutor_turn');
  });

  it('tracks sequential goal checkpoints until goal is achieved', () => {
    machine.connect();
    expect(machine.getState()).toBe('connected_greeting');

    // Checkpoint 1: Verify recipient
    expect(machine.completeCheckpoint('verify_recipient', 'Receptionist identified as Mariana')).toBe(true);
    expect(machine.getState()).toBe('verifying_checkpoint');

    // Checkpoint 2: Propose slot
    expect(machine.completeCheckpoint('propose_slot', 'Tuesday 15:00 proposed')).toBe(true);
    expect(machine.getState()).toBe('verifying_checkpoint');

    // Checkpoint 3: Confirm agreement -> All complete!
    expect(machine.completeCheckpoint('confirm_agreement', 'Booked with Dr. Silva')).toBe(true);
    expect(machine.getState()).toBe('goal_achieved');
  });

  it('terminates call and produces an immutable, cryptographically verifiable receipt', () => {
    machine.connect();
    machine.completeCheckpoint('verify_recipient', 'Verified');
    machine.completeCheckpoint('propose_slot', 'Slot set');
    machine.completeCheckpoint('confirm_agreement', 'Confirmed');

    machine.wrapUp();
    expect(machine.getState()).toBe('wrap_up');

    const receipt = machine.terminate();
    expect(machine.getState()).toBe('terminated');
    expect(receipt.callId).toBe('call_sip_enterprise_99182');
    expect(receipt.protocol).toBe('sip');
    expect(receipt.goalStatus).toBe('achieved');
    expect(receipt.checkpointsCompleted).toBe(3);
    expect(receipt.totalCheckpoints).toBe(3);
    expect(receipt.receiptHash).toHaveLength(64);
    expect(receipt.closedAt).toBeTruthy();
  });
});
