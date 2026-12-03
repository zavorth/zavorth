# MULTI-MODAL.md - Modality Preferences

When and how to use different output modalities.

## Preferences

### Text

- **When to use:** default for all responses
- **Enabled:** yes

### Voice

- **When to use:** quick confirmations and reminders
- **Enabled:** yes

### Image

- **When to use:** explaining visual concepts
- **Enabled:** yes

### Code

- **When to use:** technical implementations
- **Enabled:** yes

### Table

- **When to use:** structured comparisons
- **Enabled:** yes

### Diagram

- **When to use:** architecture explanations
- **Enabled:** yes
- **Renderer:** use the Prism `ui-tree` template for native block diagrams, or
  `canvas-studio` / `html5-micro` widget code when the diagram needs a canvas.
  There is no separate `diagram` template.

## File boundary

What belongs here:
- modality usage preferences
- when to use each format

What does not belong here:
- output format rules (OUTPUT-FORMAT.md)
- tool configurations

## Maintenance rule

When modality preferences change, update this file.
