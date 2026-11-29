import { readFileSync } from 'fs';
import { join, resolve } from 'path';

/**
 * Attachments, skills and voice are real composer affordances of the served
 * dashboard. The legacy Vite shell that this gate originally described was
 * demolished in 2e95f8abb, so the assertions now read the shipped bundle.
 */
const dashboardRoot = resolve(__dirname, '../../../assets/zavorth-control');

describe('ZavorthControlComposerAffordancesQa', () => {
  it('guards attachments, skills and voice as real composer affordances', () => {
    const app = readFileSync(join(dashboardRoot, 'scripts', 'app.js'), 'utf8');
    const css = readFileSync(join(dashboardRoot, 'styles', 'chat.css'), 'utf8');

    // The skill popover is mounted inside the compose dock, not detached from it.
    expect(app).toContain("const composeDock = document.querySelector('.compose-dock')");
    expect(app).toContain('(composeDock || composeFrame).appendChild(skillPopover)');
    expect(app).toContain("skillPopover.className = 'compose-skill-popover hidden'");

    // The selected experience profile travels with the outbound composer payload.
    expect(app).toContain('setSelectedExperienceProfile');
    expect(app).toContain('selectedExperienceProfile');

    // Attachments and voice are wired as first-class affordances.
    expect(app).toContain('buildSentAttachmentCards');
    expect(app).toContain('SpeechRecognition');

    // The scoped visual contract keeps the same surfaces.
    expect(css).toContain('.compose-skill-popover');
    expect(css).toContain('.experience-profile-panel');
    expect(css).toContain('z-index: 70');
    expect(css).toContain('.chat-attachment-card');
  });
});
