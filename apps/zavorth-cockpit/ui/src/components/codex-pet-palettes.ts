// Rarity ladder loosely mirrors real codex genetics: blue and gold lead into
// terminal fantasies whose geometry and styling key off each id.
export const CODEX_PALETTE_WEIGHTS = [
  [{ id: "crimson", shell: "#ff4f40", pod: "#ff775f" }, 26],
  [{ id: "blue", shell: "#4a7dfc", pod: "#7fa4ff" }, 7],
  [{ id: "gold", shell: "#f4b840", pod: "#f9d47a" }, 5],
  [{ id: "lumen", shell: "#1d2f4e", pod: "#2e4a77" }, 2],
  [{ id: "magma", shell: "#241214", pod: "#3a1d18" }, 2],
  [{ id: "oilslick", shell: "#15171d", pod: "#23262e" }, 2],
  [{ id: "aurora", shell: "#dce6f0", pod: "#e9f0f7" }, 2],
  [{ id: "nebula", shell: "#34255c", pod: "#4a3a7d" }, 2],
  [{ id: "banana", shell: "#f7e27d", pod: "#f3d55b" }, 2],
  // CSS values are the palette color contract; var()/rgba() pass through.
  [{ id: "mood", shell: "var(--accent, #7f77dd)", pod: "var(--accent-hover, #9a93e8)" }, 1.5],
  [{ id: "bee", shell: "#f4c531", pod: "#2b2b23" }, 1.5],
  [{ id: "rubberduck", shell: "#ffd93b", pod: "#ffb03b" }, 1.5],
  [{ id: "watermelon", shell: "#3f9d63", pod: "#4fb072" }, 1.5],
  [{ id: "podnstantine", shell: "#7546a0", pod: "#a576c4" }, 1],
  [{ id: "podiestardust", shell: "#f4ddd1", pod: "#e76545" }, 1],
  [{ id: "taylorpinch", shell: "#efcc78", pod: "#d5485c" }, 1],
  [{ id: "podtoodeetoo", shell: "#e8edf1", pod: "#3b68c4" }, 1],
  [{ id: "leonardodepinchy", shell: "#ddc595", pod: "#b99161" }, 1],
  [{ id: "shellvis", shell: "#f0c49f", pod: "#4b6694" }, 1],
  [{ id: "alexandergrahamshell", shell: "#d7c3a5", pod: "#aa8759" }, 1],
  [{ id: "podtron", shell: "#8d99a6", pod: "#a2aeba" }, 1],
  [{ id: "selene", shell: "#c9ced8", pod: "#d8dde5" }, 1],
  [{ id: "geode", shell: "#6b6474", pod: "#7d7588" }, 1],
  [{ id: "ghost", shell: "#dce8f2", pod: "#ecf3fa" }, 1],
  [{ id: "glass", shell: "#cfe4f4", pod: "#e0eef8" }, 1],
  [{ id: "split", shell: "#ff4f40", pod: "#ff775f" }, 1],
  [{ id: "sourdough", shell: "#d9a662", pod: "#e6bc82" }, 1],
  [{ id: "zombie", shell: "#9db08a", pod: "#86a17a" }, 1],
  [{ id: "plush", shell: "#e8967a", pod: "#f2b09a" }, 1],
  [{ id: "balloon", shell: "#ff5c8a", pod: "#ff7ea1" }, 1],
  [{ id: "cryptid", shell: "#6e6257", pod: "#7d7263" }, 0.9],
  [{ id: "flatpack", shell: "#d9c9a8", pod: "#d9c9a8" }, 0.9],
  [{ id: "tinfoil", shell: "#9aa4ad", pod: "#a8b2bb" }, 0.9],
  [{ id: "actual", shell: "#a63c28", pod: "#8f3220" }, 0.9],
  [{ id: "cottoncandy", shell: "#f6a8c9", pod: "#a5c6f0" }, 0.8],
  [{ id: "disco", shell: "#b8c4d8", pod: "#cbd5e6" }, 0.8],
  [{ id: "chimera", shell: "#b0685a", pod: "#b0685a" }, 0.75],
  [{ id: "pixel", shell: "#d84c3e", pod: "#ef8f6a" }, 0.7],
  [{ id: "blueprint", shell: "#123a66", pod: "#123a66" }, 0.7],
  [{ id: "phosphor", shell: "#0d2415", pod: "#0f2b19" }, 0.7],
  // Terminal ink rides a theme var so the glyph art stays legible on light
  // cards; the CSS contract passes var() values through untouched (mood).
  [
    { id: "ascii", shell: "var(--zc-pet-ascii-ink, #d8dee6)", pod: "var(--zc-pet-ascii-ink, #d8dee6)" },
    0.7,
  ],
  [{ id: "portal", shell: "#4a9df8", pod: "#ff9a2e" }, 0.7],
  [{ id: "notexture", shell: "#ff00dc", pod: "#111111" }, 0.65],
  [{ id: "loading", shell: "#3a4150", pod: "#454d5e" }, 0.65],
  [{ id: "eclipse", shell: "#14161d", pod: "#1d2026" }, 0.65],
  [{ id: "heisenbug", shell: "#262a33", pod: "#343945" }, 0.6],
  [{ id: "invisible", shell: "rgba(127,140,160,0.07)", pod: "rgba(127,140,160,0.07)" }, 0.55],
  // The classic-logo grails stay the final, strictly rarest two entries.
  [{ id: "retro", shell: "#e8262c", pod: "#f04a3e" }, 0.5],
  [{ id: "goldenretro", shell: "#e8b422", pod: "#f6cf5a" }, 0.1],
] as const;

export const CODEX_PET_PALETTES: ReadonlyArray<(typeof CODEX_PALETTE_WEIGHTS)[number][0]> =
  CODEX_PALETTE_WEIGHTS.map(([palette]) => palette);
