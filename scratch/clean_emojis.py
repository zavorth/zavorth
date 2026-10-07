import re

canvas_panel_path = r"c:\DEV WORKSPACE\Projetos\Zavorth\src\ai-gateway\app\(zavorthControl)\control\zavorth-control\components\ZavorthControlCanvasPanel.tsx"

with open(canvas_panel_path, 'r', encoding='utf-8') as f:
    code = f.read()

icons_to_add = """function CheckIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function LightningIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  );
}

function CommentBubbleIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}
"""

if 'function CheckIcon()' not in code:
    code = code.replace('function SubmitArrowIcon() {', icons_to_add + '\nfunction SubmitArrowIcon() {')

code = code.replace('\u2713 Approve Plan', '<CheckIcon /> <span>Approve Plan</span>')
code = code.replace('<span>\u26a1 Instant Zero-Token Updates</span>', '<LightningIcon /> <span>Instant Zero-Token Updates</span>')
code = code.replace('<span className="zv-comment-card-tag">\U0001f4ac Comment on Canvas</span>', '<span className="zv-comment-card-tag"><CommentBubbleIcon /> <span>Comment on Canvas</span></span>')
code = code.replace('<span className="zv-toast-icon">\u2713</span>', '<span className="zv-toast-icon"><CheckIcon /></span>')

with open(canvas_panel_path, 'w', encoding='utf-8') as f:
    f.write(code)

print("Icons added and emojis completely removed!")
