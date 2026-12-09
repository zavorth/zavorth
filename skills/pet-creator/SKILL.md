---
name: pet-creator
description: Design, hatch, and adopt custom desktop companion mascots from natural-language intent using any connected multimodal/image adapter or procedural fallback.
version: 1.0.0
---

# Pet Creator (Companion Hatching Skill)

Turns natural-language user requests (e.g. "create a minimal cybernetic fox companion", "hatch a tiny orbital robot pet") into a real companion entry ready for Zavorth's **Pet Dex** and floating desktop companion overlay.

This skill is **100% provider-agnostic** and **intent-driven**:
- Works with any configured multimodal/image adapter (`MultimodalMediaGenerationService` / `generate_image`) without locking to any single vendor or model.
- Falls back cleanly to Zavorth's mathematical `ProceduralAvatar` presets (`sentinel`, `spark`, `monolith`, `orbital`) if no image generation provider is currently connected.
- Never fabricates generated image URLs or claims artwork was created when no adapter ran.

## When to Use

- The user asks to create, generate, design, or "hatch" a new desktop pet / companion mascot.
- The user describes a mascot's species, personality, palette, or art style (`minimal`, `digital-art`, `watercolor`, `photographic`) and wants it added to their Pet Dex.

## Workflow

1. **Understand Intent & Visual Direction:**
   - Extract subject, mood, color palette, and preferred style (`digital-art`, `minimal`, `watercolor`, `photographic`).
   - Ask at most one concise clarifying question only if the concept is completely unspecified.
2. **Select Generation Path Honestly:**
   - **Connected image/media adapter:** Check available media adapters; state the visual prompt and warn if a paid cloud provider will be used, then generate a clean, centered, transparent-friendly character sprite/portrait on a neutral background.
   - **No connected image adapter:** Inform the user plainly that no image adapter is configured, and compose a tailored `ProceduralAvatar` preset + color/mood configuration or guide them to connect an adapter in Settings.
3. **Preview & Name Before Adoption:**
   - Present the hatched candidate, suggest a fitting name (short, memorable, 1–2 words), and ask for explicit confirmation before equipping or saving it.
4. **Adopt & Equip:**
   - Persist the adopted companion to the Pet Dex (`addCustomPet`) and optionally enable roaming / visibility on the desktop companion surface.
