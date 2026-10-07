import sys

canvas_panel_path = r"c:\DEV WORKSPACE\Projetos\Zavorth\src\ai-gateway\app\(zavorthControl)\control\zavorth-control\components\ZavorthControlCanvasPanel.tsx"

with open(canvas_panel_path, 'r', encoding='utf-8') as f:
    code = f.read()

# We will replace buildMeditationAppHtml with the new interactive SPA generator
old_meditation_start = "function buildMeditationAppHtml("
old_meditation_end = "function buildPackFeedHtml("

start_idx = code.find(old_meditation_start)
end_idx = code.find(old_meditation_end)

if start_idx == -1 or end_idx == -1:
    print("Could not find start or end index for buildMeditationAppHtml")
    sys.exit(1)

new_prototype_code = """function buildMeditationAppHtml(
  themeKey: 'stone' | 'moss' | 'mist' | 'clay' | 'dusk' | 'sakura' | 'ink' | 'custom' = 'stone',
  headingScale = 100,
  bodyScale = 100,
  fontFamily: 'inter' | 'playfair' | 'jetbrains' | 'syne' = 'inter',
  isDark = false,
  customAccentHex?: string,
): string {
  const themes: Record<string, { bg: string; text: string; card: string; accent: string; border: string }> = {
    stone: { bg: isDark ? '#141518' : '#f5f3ee', text: isDark ? '#f3f4f6' : '#18191b', card: isDark ? 'rgba(255,255,255,0.06)' : '#ffffff', accent: '#c85d3e', border: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)' },
    moss: { bg: isDark ? '#131913' : '#f0f4ee', text: isDark ? '#f3f4f6' : '#192018', card: isDark ? 'rgba(255,255,255,0.06)' : '#ffffff', accent: '#5b7553', border: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)' },
    mist: { bg: isDark ? '#14181d' : '#eef2f6', text: isDark ? '#f3f4f6' : '#1c2128', card: isDark ? 'rgba(255,255,255,0.06)' : '#ffffff', accent: '#7b8794', border: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)' },
    clay: { bg: isDark ? '#1c1611' : '#fbf7f1', text: isDark ? '#f3f4f6' : '#231d16', card: isDark ? 'rgba(255,255,255,0.06)' : '#ffffff', accent: '#c99a6b', border: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)' },
    dusk: { bg: '#171822', text: '#f3f4f6', card: 'rgba(255,255,255,0.07)', accent: '#8b8fb3', border: 'rgba(255,255,255,0.12)' },
    sakura: { bg: isDark ? '#1c1414' : '#fcf5f5', text: isDark ? '#f3f4f6' : '#241a1a', card: isDark ? 'rgba(255,255,255,0.06)' : '#ffffff', accent: '#d4a5a5', border: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)' },
    ink: { bg: '#101114', text: '#f9fafb', card: '#181a20', accent: '#e5e7eb', border: 'rgba(255,255,255,0.14)' },
  };
  const activeAccent = (themeKey === 'custom' && customAccentHex) ? customAccentHex : (themes[themeKey]?.accent || '#5b7553');
  const t = themeKey === 'custom' && customAccentHex
    ? { bg: isDark ? '#111216' : '#f8f7f5', text: isDark ? '#f3f4f6' : '#18191b', card: isDark ? 'rgba(255,255,255,0.06)' : '#ffffff', accent: customAccentHex, border: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)' }
    : (themes[themeKey] || themes.stone);

  const fonts: Record<string, string> = {
    inter: "'Inter', -apple-system, sans-serif",
    playfair: "'Playfair Display', Georgia, serif",
    jetbrains: "'JetBrains Mono', monospace",
    syne: "'Syne', sans-serif",
  };
  const font = fonts[fontFamily] || fonts.inter;
  const hScale = headingScale / 100;
  const bScale = bodyScale / 100;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">
<style>
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
body {
  margin: 0;
  padding: 56px 18px 90px 18px;
  background: ${t.bg};
  color: ${t.text};
  font-family: ${font};
  -webkit-font-smoothing: antialiased;
  min-height: 100vh;
  user-select: none;
}
.zv-screen { display: none; }
.zv-screen.active { display: block; animation: zvScreenFade 0.22s ease-out; }
@keyframes zvScreenFade { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }

/* App Header */
.app-header { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 20px; }
.greeting { font-size: ${11 * bScale}px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.6; }
.user-name { font-size: ${26 * hScale}px; font-weight: 750; margin: 3px 0 0 0; letter-spacing: -0.02em; }
.status-badge { font-size: 11px; font-weight: 600; padding: 4px 10px; border-radius: 12px; background: ${t.card}; border: 1px solid ${t.border}; display: inline-flex; align-items: center; gap: 5px; }
.status-dot { width: 6px; height: 6px; border-radius: 50%; background: ${t.accent}; display: inline-block; }

/* Intention Card */
.intention-card {
  background: ${t.card};
  border: 1px solid ${t.border};
  border-radius: 18px;
  padding: 16px 18px;
  margin-bottom: 18px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.03);
}
.intention-tag { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: ${t.accent}; margin-bottom: 6px; }
.intention-quote { font-size: ${13 * bScale}px; font-style: italic; line-height: 1.45; opacity: 0.88; }

/* Section Label */
.section-label { font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; opacity: 0.55; margin-bottom: 10px; }

/* Audio Player Card */
.player-card {
  background: ${t.card};
  border: 1px solid ${t.border};
  border-radius: 20px;
  padding: 18px;
  margin-bottom: 18px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.03);
}
.player-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
.player-tag { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: ${t.accent}; }
.player-title { font-size: ${18 * hScale}px; font-weight: 700; margin: 0 0 12px 0; }
.player-track { display: flex; align-items: center; gap: 12px; }
.play-btn {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: ${t.accent};
  color: #ffffff;
  border: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.15s ease, opacity 0.15s ease;
  flex-shrink: 0;
}
.play-btn:active { transform: scale(0.92); }
.track-info { flex: 1; }
.track-progress-bg { width: 100%; height: 5px; background: rgba(0,0,0,0.08); border-radius: 3px; overflow: hidden; margin-bottom: 6px; }
.track-progress-fill { width: 45%; height: 100%; background: ${t.accent}; border-radius: 3px; transition: width 0.3s ease; }
.track-times { display: flex; justify-content: space-between; font-size: 10.5px; opacity: 0.6; }

/* Quick Exercise Chips */
.chips-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 18px; }
.chip-btn {
  background: ${t.card};
  border: 1px solid ${t.border};
  border-radius: 14px;
  padding: 12px 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  transition: all 0.15s ease;
  color: ${t.text};
}
.chip-btn:hover, .chip-btn:active { border-color: ${t.accent}; background: ${t.card}; transform: translateY(-1px); }
.chip-btn svg { color: ${t.accent}; }
.chip-label { font-size: 11px; font-weight: 600; text-align: center; }

/* Interactive Meditate Screen */
.breathe-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px 0 20px 0;
}
.breathe-visualizer {
  width: 140px;
  height: 140px;
  border-radius: 50%;
  border: 2px solid ${t.accent};
  background: radial-gradient(circle, ${t.accent}22 0%, transparent 70%);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  margin-bottom: 20px;
  transition: transform 4s cubic-bezier(0.4, 0, 0.2, 1);
}
.breathe-visualizer.breathing {
  animation: breatheCycle 8s infinite ease-in-out;
}
@keyframes breatheCycle {
  0%, 100% { transform: scale(0.9); }
  50% { transform: scale(1.35); }
}
.breathe-phase { font-size: 13.5px; font-weight: 700; color: ${t.accent}; margin-bottom: 4px; }
.breathe-timer { font-size: 11px; opacity: 0.65; }
.breathe-control-btn {
  background: ${t.accent};
  color: #fff;
  border: none;
  padding: 10px 24px;
  border-radius: 20px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: transform 0.15s;
}
.breathe-control-btn:active { transform: scale(0.96); }

.presets-row { display: flex; gap: 8px; margin: 16px 0; overflow-x: auto; }
.preset-chip {
  padding: 6px 14px;
  border-radius: 12px;
  background: ${t.card};
  border: 1px solid ${t.border};
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.preset-chip.active { background: ${t.accent}; color: #fff; border-color: ${t.accent}; }

/* Profile Screen */
.streak-card {
  background: ${t.card};
  border: 1px solid ${t.border};
  border-radius: 18px;
  padding: 16px;
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 16px;
}
.streak-icon {
  width: 44px;
  height: 44px;
  border-radius: 14px;
  background: ${t.accent}22;
  color: ${t.accent};
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.streak-title { font-size: 14px; font-weight: 700; }
.streak-sub { font-size: 11px; opacity: 0.6; margin-top: 2px; }

/* 7-Day Chart */
.chart-card {
  background: ${t.card};
  border: 1px solid ${t.border};
  border-radius: 18px;
  padding: 16px;
  margin-bottom: 16px;
}
.chart-title { font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; opacity: 0.6; margin-bottom: 12px; }
.chart-bars { display: flex; justify-content: space-between; align-items: flex-end; height: 90px; padding-top: 10px; }
.chart-col { display: flex; flex-direction: column; align-items: center; gap: 6px; flex: 1; }
.chart-bar-bg { width: 16px; height: 60px; background: rgba(0,0,0,0.06); border-radius: 8px; display: flex; align-items: flex-end; overflow: hidden; }
.chart-bar-fill { width: 100%; background: ${t.accent}; border-radius: 8px; transition: height 0.3s; }
.chart-day { font-size: 10px; font-weight: 600; opacity: 0.65; }

/* Tab Bar (Floating Navigation Dock) */
.tab-bar {
  position: fixed;
  bottom: 12px;
  left: 18px;
  right: 18px;
  height: 54px;
  background: ${isDark ? 'rgba(28, 30, 38, 0.92)' : 'rgba(255, 255, 255, 0.92)'};
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  border-radius: 28px;
  border: 1px solid ${t.border};
  display: flex;
  align-items: center;
  justify-content: space-around;
  padding: 0 8px;
  box-shadow: 0 10px 30px rgba(0,0,0,0.1);
  z-index: 99;
}
.tab-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  background: none;
  border: none;
  cursor: pointer;
  color: ${isDark ? '#9ca3af' : '#6b7280'};
  font-size: 10.5px;
  font-weight: 600;
  padding: 6px 16px;
  border-radius: 20px;
  transition: all 0.15s ease;
}
.tab-btn.active {
  color: ${t.accent};
  background: ${t.accent}15;
}
.tab-btn svg { width: 17px; height: 17px; }
</style>
</head>
<body>

<!-- SCREEN 1: HOME -->
<div id="screen-home" class="zv-screen active">
  <div class="app-header">
    <div>
      <div class="greeting">GOOD MORNING</div>
      <div class="user-name">Jared</div>
    </div>
    <div class="status-badge"><span class="status-dot"></span> Mindful</div>
  </div>

  <div class="intention-card">
    <div class="intention-tag">Daily Intention</div>
    <div class="intention-quote">&ldquo;Let each breath return you to what is already whole.&rdquo;</div>
  </div>

  <div class="section-label">Soundscape In Focus</div>
  <div class="player-card">
    <div class="player-top">
      <span class="player-tag">Ambient Flow</span>
      <span style="font-size:11px;opacity:0.65;" id="zv-soundscape-status">Ready</span>
    </div>
    <div class="player-title" id="zv-player-title">Forest Rain &amp; Stream</div>
    <div class="player-track">
      <button type="button" class="play-btn" id="zv-play-btn" onclick="toggleAudio()" aria-label="Play/Pause Soundscape">
        <svg id="play-icon" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
      </button>
      <div class="track-info">
        <div class="track-progress-bg">
          <div class="track-progress-fill" id="zv-progress-fill"></div>
        </div>
        <div class="track-times">
          <span id="zv-time-elapsed">12:44</span>
          <span>17:16 remaining</span>
        </div>
      </div>
    </div>
  </div>

  <div class="section-label">Quick Practices</div>
  <div class="chips-grid">
    <button type="button" class="chip-btn" onclick="switchTab('meditate')">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/></svg>
      <span class="chip-label">Breathwork</span>
    </button>
    <button type="button" class="chip-btn" onclick="switchTab('meditate')">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
      <span class="chip-label">Soundscapes</span>
    </button>
    <button type="button" class="chip-btn" onclick="switchTab('profile')">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
      <span class="chip-label">Night Rest</span>
    </button>
  </div>
</div>

<!-- SCREEN 2: MEDITATE -->
<div id="screen-meditate" class="zv-screen">
  <div class="app-header">
    <div>
      <div class="greeting">BREATH &amp; FOCUS</div>
      <div class="user-name">Meditate</div>
    </div>
  </div>

  <div class="intention-card" style="text-align:center;">
    <div class="breathe-container">
      <div class="breathe-visualizer" id="zv-breathe-circle">
        <div class="breathe-phase" id="zv-breathe-text">Inhale</div>
        <div class="breathe-timer">4s rhythm</div>
      </div>
      <button type="button" class="breathe-control-btn" id="zv-breathe-toggle" onclick="toggleBreathing()">Start Breath Guide</button>
    </div>
  </div>

  <div class="section-label">Select Ambient Frequency</div>
  <div class="presets-row">
    <button type="button" class="preset-chip active" onclick="selectPreset(this, 'Forest Rain & Stream')">Forest Rain</button>
    <button type="button" class="preset-chip" onclick="selectPreset(this, 'Ocean Drift & Horizon')">Ocean Drift</button>
    <button type="button" class="preset-chip" onclick="selectPreset(this, 'Zen Bell & Silence')">Zen Garden</button>
    <button type="button" class="preset-chip" onclick="selectPreset(this, 'Night Rain Campfire')">Campfire</button>
  </div>
</div>

<!-- SCREEN 3: PROFILE -->
<div id="screen-profile" class="zv-screen">
  <div class="app-header">
    <div>
      <div class="greeting">JOURNEY STATS</div>
      <div class="user-name">Your Practice</div>
    </div>
  </div>

  <div class="streak-card">
    <div class="streak-icon">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>
    </div>
    <div>
      <div class="streak-title">7 Days Active Streak</div>
      <div class="streak-sub">428 total mindful minutes recorded</div>
    </div>
  </div>

  <div class="chart-card">
    <div class="chart-title">Weekly Mindful Minutes</div>
    <div class="chart-bars">
      <div class="chart-col"><div class="chart-bar-bg"><div class="chart-bar-fill" style="height:45%;"></div></div><span class="chart-day">M</span></div>
      <div class="chart-col"><div class="chart-bar-bg"><div class="chart-bar-fill" style="height:70%;"></div></div><span class="chart-day">T</span></div>
      <div class="chart-col"><div class="chart-bar-bg"><div class="chart-bar-fill" style="height:60%;"></div></div><span class="chart-day">W</span></div>
      <div class="chart-col"><div class="chart-bar-bg"><div class="chart-bar-fill" style="height:85%;"></div></div><span class="chart-day">T</span></div>
      <div class="chart-col"><div class="chart-bar-bg"><div class="chart-bar-fill" style="height:50%;"></div></div><span class="chart-day">F</span></div>
      <div class="chart-col"><div class="chart-bar-bg"><div class="chart-bar-fill" style="height:95%;"></div></div><span class="chart-day">S</span></div>
      <div class="chart-col"><div class="chart-bar-bg"><div class="chart-bar-fill" style="height:80%;"></div></div><span class="chart-day">S</span></div>
    </div>
  </div>
</div>

<!-- BOTTOM NAVIGATION DOCK -->
<nav class="tab-bar" aria-label="App Navigation">
  <button type="button" class="tab-btn active" id="tab-home" onclick="switchTab('home')">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
    <span>Home</span>
  </button>
  <button type="button" class="tab-btn" id="tab-meditate" onclick="switchTab('meditate')">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
    <span>Meditate</span>
  </button>
  <button type="button" class="tab-btn" id="tab-profile" onclick="switchTab('profile')">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
    <span>Profile</span>
  </button>
</nav>

<script>
function switchTab(tabId) {
  document.querySelectorAll('.zv-screen').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));
  const s = document.getElementById('screen-' + tabId);
  const t = document.getElementById('tab-' + tabId);
  if (s) s.classList.add('active');
  if (t) t.classList.add('active');
}

let isPlaying = false;
let elapsed = 764;
let playTimer = null;
function toggleAudio() {
  isPlaying = !isPlaying;
  const btn = document.getElementById('zv-play-btn');
  const bar = document.getElementById('zv-progress-fill');
  const time = document.getElementById('zv-time-elapsed');
  const status = document.getElementById('zv-soundscape-status');
  if (isPlaying) {
    btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>';
    bar.style.width = '72%';
    if (status) status.textContent = 'Playing';
    playTimer = setInterval(() => {
      elapsed++;
      const m = Math.floor(elapsed / 60);
      const s = elapsed % 60;
      if (time) time.textContent = m + ':' + (s < 10 ? '0' : '') + s;
    }, 1000);
  } else {
    btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>';
    bar.style.width = '45%';
    if (status) status.textContent = 'Paused';
    clearInterval(playTimer);
  }
}

let isBreathing = false;
function toggleBreathing() {
  isBreathing = !isBreathing;
  const circle = document.getElementById('zv-breathe-circle');
  const btn = document.getElementById('zv-breathe-toggle');
  const txt = document.getElementById('zv-breathe-text');
  if (isBreathing) {
    circle.classList.add('breathing');
    btn.textContent = 'Pause Exercise';
    txt.textContent = 'Deep Inhale...';
  } else {
    circle.classList.remove('breathing');
    btn.textContent = 'Start Breath Guide';
    txt.textContent = 'Ready';
  }
}

function selectPreset(el, name) {
  document.querySelectorAll('.preset-chip').forEach(c => c.classList.remove('active'));
  el.classList.add('active');
  const pt = document.getElementById('zv-player-title');
  if (pt) pt.textContent = name;
}
</script>
</body>
</html>`;
}

function buildSonicRadarHtml(
  themeKey: 'stone' | 'moss' | 'mist' | 'clay' | 'dusk' | 'sakura' | 'ink' | 'custom' = 'stone',
  headingScale = 100,
  bodyScale = 100,
  fontFamily: 'inter' | 'playfair' | 'jetbrains' | 'syne' = 'inter',
  isDark = false,
  customAccentHex?: string,
): string {
  const accent = customAccentHex || '#3b82f6';
  const bg = isDark ? '#0f1117' : '#f4f6fb';
  const text = isDark ? '#f8fafc' : '#111827';
  const card = isDark ? 'rgba(255,255,255,0.06)' : '#ffffff';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
* { box-sizing: border-box; }
body { margin:0; padding:56px 18px 80px 18px; background:${bg}; color:${text}; font-family:-apple-system, sans-serif; }
.header { display:flex; justify-content:space-between; align-items:center; margin-bottom:18px; }
.title { font-size:20px; font-weight:750; }
.sub { font-size:11px; opacity:0.6; }
.radar-card { background:${card}; border-radius:18px; padding:18px; border:1px solid rgba(0,0,0,0.06); margin-bottom:16px; text-align:center; }
.slider-group { display:flex; flex-direction:column; gap:12px; margin-top:14px; text-align:left; }
.slider-row { display:flex; justify-content:space-between; font-size:11.5px; font-weight:600; margin-bottom:4px; }
.slider { width:100%; accent-color:${accent}; }
</style></head><body>
<div class="header"><div><div class="sub">FREQUENCY MIXER</div><div class="title">Sonic Waves</div></div><span style="font-size:11px;padding:4px 8px;border-radius:10px;background:${accent}22;color:${accent};font-weight:600;">ACTIVE</span></div>
<div class="radar-card">
  <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:${accent};">432Hz Binaural Field</div>
  <div class="slider-group">
    <div><div class="slider-row"><span>Rainfall</span><span>70%</span></div><input type="range" class="slider" value="70"></div>
    <div><div class="slider-row"><span>White Noise</span><span>45%</span></div><input type="range" class="slider" value="45"></div>
    <div><div class="slider-row"><span>Delta Waves</span><span>80%</span></div><input type="range" class="slider" value="80"></div>
  </div>
</div>
</body></html>`;
}

function buildZenTimerHtml(
  themeKey: 'stone' | 'moss' | 'mist' | 'clay' | 'dusk' | 'sakura' | 'ink' | 'custom' = 'stone',
  headingScale = 100,
  bodyScale = 100,
  fontFamily: 'inter' | 'playfair' | 'jetbrains' | 'syne' = 'inter',
  isDark = false,
  customAccentHex?: string,
): string {
  const accent = customAccentHex || '#8b5cf6';
  const bg = isDark ? '#121218' : '#f8f6fc';
  const text = isDark ? '#f8fafc' : '#181822';
  const card = isDark ? 'rgba(255,255,255,0.06)' : '#ffffff';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
* { box-sizing: border-box; }
body { margin:0; padding:56px 18px 80px 18px; background:${bg}; color:${text}; font-family:Georgia, serif; }
.header { text-align:center; margin-bottom:24px; }
.title { font-size:22px; font-weight:700; }
.timer-circle { width:150px; height:150px; border-radius:50%; border:3px solid ${accent}; margin:20px auto; display:flex; flex-direction:column; align-items:center; justify-content:center; }
.time { font-size:32px; font-weight:700; font-family:monospace; }
.btn { background:${accent}; color:#fff; border:none; padding:10px 24px; border-radius:20px; font-size:12px; cursor:pointer; }
</style></head><body>
<div class="header"><div class="title">Zen Silence</div><div style="font-size:12px;opacity:0.6;margin-top:4px;">Pure countdown &amp; stillness</div></div>
<div class="timer-circle"><div class="time">15:00</div><small style="opacity:0.6;">remaining</small></div>
<div style="text-align:center;margin-top:20px;"><button class="btn">Begin Bell</button></div>
</body></html>`;
}
"""

code = code[:start_idx] + new_prototype_code + code[end_idx:]

with open(canvas_panel_path, 'w', encoding='utf-8') as f:
    f.write(code)

print("Prototypes updated successfully.")
