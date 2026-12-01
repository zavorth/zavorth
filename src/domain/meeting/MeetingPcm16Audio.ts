const MAX_PCM16_AUDIO_BYTES = 28_800_000;

export interface MeetingPcm16Wav {
  readonly audio: Buffer;
  readonly sampleRate: number;
}

export function wrapMeetingPcm16Wav(
  audio: Buffer,
  sampleRate: number,
  channels = 1,
): Buffer {
  if (!Buffer.isBuffer(audio) || audio.byteLength === 0 || audio.byteLength % 2 !== 0 ||
    audio.byteLength > MAX_PCM16_AUDIO_BYTES) {
    throw new Error('Meeting PCM16 audio must be non-empty, even-byte, and within the size limit.');
  }
  if (!Number.isSafeInteger(sampleRate) || sampleRate < 8_000 || sampleRate > 96_000) {
    throw new Error('Meeting PCM16 audio has an invalid sample rate.');
  }
  if (!Number.isSafeInteger(channels) || channels < 1 || channels > 2) {
    throw new Error('Meeting PCM16 audio must have one or two channels.');
  }

  const blockAlign = channels * 2;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 4, 'ascii');
  header.writeUInt32LE(36 + audio.byteLength, 4);
  header.write('WAVE', 8, 4, 'ascii');
  header.write('fmt ', 12, 4, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * blockAlign, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 4, 'ascii');
  header.writeUInt32LE(audio.byteLength, 40);
  return Buffer.concat([header, audio]);
}

export function readMeetingPcm16Wav(value: Buffer): MeetingPcm16Wav {
  if (!Buffer.isBuffer(value) || value.byteLength < 44 ||
    value.byteLength > MAX_PCM16_AUDIO_BYTES + 1_048_576 ||
    value.toString('ascii', 0, 4) !== 'RIFF' || value.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('The Meeting speech provider did not return a valid RIFF/WAVE payload.');
  }
  const riffEnd = value.readUInt32LE(4) + 8;
  if (riffEnd > value.byteLength || riffEnd < 44) {
    throw new Error('The Meeting speech provider returned a truncated RIFF/WAVE payload.');
  }

  let offset = 12;
  let format: { audioFormat: number; channels: number; sampleRate: number; blockAlign: number; bitsPerSample: number } | undefined;
  let audio: Buffer | undefined;
  while (offset + 8 <= riffEnd) {
    const chunkId = value.toString('ascii', offset, offset + 4);
    const chunkSize = value.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + chunkSize;
    if (dataEnd > riffEnd) {
      throw new Error('The Meeting speech provider returned a truncated WAV chunk.');
    }
    if (chunkId === 'fmt ') {
      if (chunkSize < 16) throw new Error('The Meeting speech provider returned an invalid WAV format chunk.');
      format = {
        audioFormat: value.readUInt16LE(dataStart),
        channels: value.readUInt16LE(dataStart + 2),
        sampleRate: value.readUInt32LE(dataStart + 4),
        blockAlign: value.readUInt16LE(dataStart + 12),
        bitsPerSample: value.readUInt16LE(dataStart + 14),
      };
    } else if (chunkId === 'data') {
      if (audio) throw new Error('The Meeting speech provider returned multiple WAV data chunks.');
      audio = value.subarray(dataStart, dataEnd);
    }
    offset = dataEnd + (chunkSize % 2);
  }

  if (!format || format.audioFormat !== 1 || format.channels !== 1 || format.bitsPerSample !== 16 ||
    format.blockAlign !== 2 || !Number.isSafeInteger(format.sampleRate) ||
    format.sampleRate < 8_000 || format.sampleRate > 96_000) {
    throw new Error('The Meeting speech provider must return mono PCM16 WAV audio at a supported sample rate.');
  }
  if (!audio || audio.byteLength === 0 || audio.byteLength % 2 !== 0 ||
    audio.byteLength > MAX_PCM16_AUDIO_BYTES) {
    throw new Error('The Meeting speech provider returned empty, odd-byte, or oversized PCM16 audio.');
  }
  return { audio, sampleRate: format.sampleRate };
}
