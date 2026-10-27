/**
 * Widget render transcript — the text form of every generated surface a run
 * produced, kept so the run's own reply can carry it.
 *
 * Channels already deliver the run's reply text; there is no need for a
 * second delivery path. This store is the seam: the channel bridge records
 * what each generated surface degrades to, and the executor appends it to
 * the reply for surfaces that cannot paint the frame. Interactive surfaces
 * mount the frame on their own path and read nothing from here.
 */

export class WidgetRenderTranscript {
  private readonly byRun = new Map<string, string[]>();

  /** Records one degraded text form for a run. */
  public add(runId: string, text: string): void {
    const key = String(runId || '').trim();
    const value = String(text || '').trim();
    if (!key || !value) return;
    const entries = this.byRun.get(key) ?? [];
    entries.push(value);
    this.byRun.set(key, entries);
  }

  /** Returns the recorded forms and clears them for the run. */
  public take(runId: string): string[] {
    const key = String(runId || '').trim();
    const entries = this.byRun.get(key) ?? [];
    this.byRun.delete(key);
    return entries;
  }
}
