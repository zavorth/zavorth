import { VideoHandler } from '../../../../../../src/domain/channels/infrastructure/telegram/media/VideoHandler';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('VideoHandler', () => {
  it('parses JSON payloads with XSSI prefixes safely', () => {
    const handler = asPartial(Object.create(VideoHandler.prototype));

    const parsed = handler.parseJsonPayload(`)]}'\n{"ok":true,"items":[1,2,3]}`, 'test');

    expect(parsed).toEqual({ ok: true, items: [1, 2, 3] });
  });

  it('extracts the YouTube player response from embedded HTML', () => {
    const handler = asPartial(Object.create(VideoHandler.prototype));
    const html = `
      <html>
        <script>
          var ytInitialPlayerResponse = {"videoDetails":{"title":"Demo { }","lengthSeconds":"42"}};
        </script>
      </html>
    `;

    const parsed = handler.extractYouTubePlayerResponse(html);

    expect(parsed.videoDetails.title).toBe('Demo { }');
    expect(parsed.videoDetails.lengthSeconds).toBe('42');
  });
});
