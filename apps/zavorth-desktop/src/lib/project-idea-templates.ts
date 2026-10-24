export interface ProjectIdeaTemplate {
  emoji: string
  label: string
  idea: string
}

export const PROJECT_IDEA_TEMPLATES: ProjectIdeaTemplate[] = [
  {
    emoji: '🎮',
    label: 'Game jam',
    idea: 'A tiny browser game built in a weekend.\n\n- One core mechanic, juicy feedback\n- No build step — single HTML/JS file\n- Playable in under 60 seconds'
  },
  {
    emoji: '📚',
    label: 'Novel',
    idea: 'A novel-in-progress.\n\n- Track chapters, characters, and timeline\n- Daily word-count goal\n- Keep research notes beside the draft'
  },
  {
    emoji: '🤖',
    label: 'Discord bot',
    idea: 'A Discord bot for a small community.\n\n- Slash commands + a fun daily ritual\n- Lightweight persistence\n- Deploy somewhere free'
  },
  {
    emoji: '📊',
    label: 'Data viz',
    idea: 'An interactive visualization of a dataset I care about.\n\n- Pick the dataset and the one question it answers\n- Clean → chart → annotate\n- Shareable as a single page'
  },
  {
    emoji: '🎨',
    label: 'Generative art',
    idea: 'A generative art piece.\n\n- One algorithm, lots of seeds\n- Export high-res stills\n- A gallery of the best outputs'
  },
  {
    emoji: '🍳',
    label: 'Recipe box',
    idea: 'A personal recipe collection.\n\n- Searchable by ingredient and mood\n- Scale servings on the fly\n- Auto-build a shopping list'
  },
  {
    emoji: '🧪',
    label: 'Research log',
    idea: 'A research notebook for an open question.\n\n- Log experiments, results, and dead ends\n- Cite sources inline\n- Weekly synthesis of what I learned'
  },
  {
    emoji: '💸',
    label: 'Budget tracker',
    idea: 'A dead-simple monthly budget.\n\n- Three categories max (needs / wants / savings)\n- Fast entry from mobile\n- A single chart that tells the truth'
  },
  {
    emoji: '🎧',
    label: 'Podcast feed',
    idea: 'A hand-curated podcast RSS feed.\n\n- Valid XML, hosted anywhere static\n- Cover art + show notes\n- Test in real podcast players'
  },
  {
    emoji: '⚡',
    label: 'CLI utility',
    idea: 'A tiny command-line tool that scratches one itch.\n\n- One flag, does one thing fast\n- Colorful help text, zero config\n- Easy to install with a one-liner'
  },
  {
    emoji: '🗂️',
    label: 'Personal wiki',
    idea: 'A digital garden of interlinked markdown notes.\n\n- Wikilinks between pages\n- Fast fuzzy-search across everything\n- Zero proprietary lock-in'
  },
  {
    emoji: '📦',
    label: 'Inventory',
    idea: 'A tracker for collections, tools, or supplies.\n\n- Barcode/QR scanning from a phone\n- Quantity alerts when running low\n- Export to CSV anytime'
  },
  {
    emoji: '🧠',
    label: 'Flashcards',
    idea: 'A spaced-repetition flashcard app.\n\n- Quick card capture\n- Simple SM-2 scheduling\n- A daily review that fits in 5 minutes'
  },
  {
    emoji: '✍️',
    label: 'Screenplay',
    idea: 'A short screenplay.\n\n- Logline → beats → scenes\n- Proper format, distraction-free\n- A table read by the end'
  },
  {
    emoji: '🔭',
    label: 'Learn-by-building',
    idea: "A project to learn a thing I've been avoiding.\n\n- Smallest real thing that teaches it\n- Notes on every gotcha\n- A writeup when it works"
  }
]

export function randomIdeaTemplates(sampleSize = 6): ProjectIdeaTemplate[] {
  const clonedCatalog = [...PROJECT_IDEA_TEMPLATES]

  for (let cursor = clonedCatalog.length - 1; cursor > 0; cursor -= 1) {
    const swapTarget = Math.floor(Math.random() * (cursor + 1))
    const placeholder = clonedCatalog[cursor]
    clonedCatalog[cursor] = clonedCatalog[swapTarget]
    clonedCatalog[swapTarget] = placeholder
  }

  return clonedCatalog.slice(0, Math.min(sampleSize, clonedCatalog.length))
}
