import { readFileSync } from 'fs';
import {join, resolve} from 'path';


const rootDir = resolve(__dirname, '../../../');

describe('ZavorthControlChatVisualQa', () => {
  it('exposes a real browser chat visual QA gate without redesigning the zavorthControl', () => {
    const script = readFileSync(
      join(rootDir, 'scripts/zavorthControl-chat-visual-qa.ts'),
      'utf8',
    );
    const docs = readFileSync(
      join(rootDir, 'docs/product-direction.md'),
      'utf8',
    );

    // The QA gates run directly through tsx (see scripts/zavorthControl-chat-visual-qa.ts);
    // the retired npm umbrella wiring was removed from package.json.
    expect(script).toContain('assets", "zavorthControl"');
    expect(script).toContain('preserves-user-zavorthControl-shell');
    expect(script).toContain('no-message-sent-toast');
    expect(script).toContain('no-scroll-jump-after-send');
    expect(script).toContain('simple-chat-has-no-artifact-card');
    expect(script).toContain('approval-card-appears-for-risky-command');
    expect(script).toContain('artifact-card-only-for-explicit-deliverable');
    expect(script).toContain('current-model-label-is-real');
    expect(script).toContain('Historical message');
    expect(script).toContain('PDF report');
    expect(script).toContain('gemini-2.5-flash');
    expect(docs).toContain('qa:zavorthControl-chat-visual');
    expect(docs).toContain('no message-sent popup');
    expect(docs).toContain('no jump to the top');
  });
});
