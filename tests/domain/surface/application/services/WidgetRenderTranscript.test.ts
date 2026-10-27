import { WidgetRenderTranscript } from '../../../../../src/domain/surface/application/services/WidgetRenderTranscript.js';

describe('WidgetRenderTranscript', () => {
  it('records and clears one form per run', () => {
    const transcript = new WidgetRenderTranscript();

    transcript.add('run-1', 'build ok');
    transcript.add('run-1', 'tests ok');
    expect(transcript.take('run-1')).toEqual(['build ok', 'tests ok']);
    expect(transcript.take('run-1')).toEqual([]);
  });

  it('keeps runs isolated', () => {
    const transcript = new WidgetRenderTranscript();

    transcript.add('run-1', 'only run one');
    transcript.add('run-2', 'only run two');

    expect(transcript.take('run-1')).toEqual(['only run one']);
    expect(transcript.take('run-2')).toEqual(['only run two']);
  });

  it('ignores empty runs and empty text', () => {
    const transcript = new WidgetRenderTranscript();

    transcript.add('', 'sem run');
    transcript.add('run-1', '   ');

    expect(transcript.take('run-1')).toEqual([]);
  });
});
