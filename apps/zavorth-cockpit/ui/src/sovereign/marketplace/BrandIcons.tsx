import type { JSX } from "solid-js";

export interface BrandIconProps {
  name: string;
  size?: number;
}

export function BrandIcon(props: BrandIconProps): JSX.Element {
  const s = () => props.size ?? 36;
  const n = () => (props.name || "").toLowerCase();

  // Channels & Platforms
  if (n() === "telegram" || n().includes("telegram")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#229ED9", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(34,158,217,0.3)" }}>
        <svg width={s() * 0.6} height={s() * 0.6} viewBox="0 0 24 24" fill="#ffffff">
          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.75-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z" />
        </svg>
      </div>
    );
  }

  if (n() === "discord" || n().includes("discord")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#5865F2", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(88,101,242,0.3)" }}>
        <svg width={s() * 0.6} height={s() * 0.6} viewBox="0 0 24 24" fill="#ffffff">
          <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.929 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.893.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
        </svg>
      </div>
    );
  }

  if (n() === "whatsapp" || n().includes("whatsapp")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#25D366", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(37,211,102,0.3)" }}>
        <svg width={s() * 0.6} height={s() * 0.6} viewBox="0 0 24 24" fill="#ffffff">
          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91C2.13 13.66 2.59 15.36 3.45 16.86L2.05 22L7.3 20.62C8.75 21.41 10.38 21.83 12.04 21.83C17.5 21.83 21.95 17.38 21.95 11.92C21.95 9.27 20.92 6.78 19.05 4.91C17.18 3.03 14.69 2 12.04 2M12.05 3.67C14.25 3.67 16.31 4.53 17.87 6.09C19.42 7.65 20.28 9.72 20.28 11.92C20.28 16.46 16.58 20.15 12.04 20.15C10.56 20.15 9.11 19.76 7.85 19L7.55 18.83L4.43 19.65L5.26 16.61L5.06 16.29C4.24 15 3.8 13.47 3.8 11.91C3.81 7.37 7.5 3.67 12.05 3.67M9.04 6.7C8.84 6.7 8.52 6.77 8.25 7.07C7.97 7.37 7.21 8.09 7.21 9.54C7.21 11 8.27 12.4 8.42 12.6C8.57 12.8 10.45 15.7 13.34 16.95C14.03 17.25 14.56 17.43 14.98 17.56C15.67 17.78 16.3 17.75 16.79 17.68C17.34 17.6 18.48 16.99 18.72 16.32C18.96 15.65 18.96 15.07 18.89 14.96C18.81 14.84 18.61 14.77 18.31 14.62C18.01 14.47 16.54 13.75 16.27 13.65C16 13.55 15.8 13.5 15.6 13.8C15.4 14.1 14.83 14.77 14.66 14.96C14.48 15.16 14.31 15.18 14.01 15.03C13.71 14.88 12.75 14.57 11.62 13.56C10.74 12.77 10.14 11.8 9.97 11.5C9.8 11.2 9.95 11.04 10.1 10.89C10.24 10.75 10.41 10.53 10.56 10.36C10.71 10.18 10.76 10.06 10.86 9.86C10.96 9.66 10.91 9.48 10.84 9.33C10.76 9.18 10.19 7.78 9.95 7.22C9.72 6.67 9.48 6.75 9.31 6.74C9.15 6.73 9 6.7 9.04 6.7Z" />
        </svg>
      </div>
    );
  }

  if (n() === "slack" || n().includes("slack")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#4A154B", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(74,21,75,0.3)" }}>
        <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none">
          <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zm1.271 0a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313z" fill="#E01E5A" />
          <path d="M8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zm0 1.271a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312z" fill="#36C5F0" />
          <path d="M18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zm-1.269 0a2.528 2.528 0 0 1-2.522 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.522 2.522v6.312z" fill="#2EB67D" />
          <path d="M15.165 18.956a2.528 2.528 0 0 1 2.522 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zm0-1.269a2.527 2.527 0 0 1-2.52-2.522 2.528 2.528 0 0 1 2.52-2.522h6.313A2.528 2.528 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.522h-6.313z" fill="#ECB22E" />
        </svg>
      </div>
    );
  }

  if (n() === "teams" || n().includes("teams")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#464EB8", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(70,78,184,0.3)" }}>
        <span style={{ "font-size": "15px", "font-weight": "800", color: "#ffffff", "font-family": "system-ui, sans-serif" }}>T</span>
      </div>
    );
  }

  if (n() === "signal" || n().includes("signal")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#3A76F0", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(58,118,240,0.3)" }}>
        <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      </div>
    );
  }

  if (n() === "matrix" || n().includes("matrix")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#040404", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(0,180,160,0.3)" }}>
        <span style={{ "font-size": "13px", "font-weight": "700", color: "#00b4a0", "font-family": "monospace" }}>[m]</span>
      </div>
    );
  }

  if (n() === "email" || n().includes("email")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "linear-gradient(135deg, #288BF7 0%, #0066DF 100%)", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(0,102,223,0.3)" }}>
        <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
          <polyline points="22,6 12,13 2,6" />
        </svg>
      </div>
    );
  }

  if (n() === "googlechat" || n().includes("googlechat")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#00AC47", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(0,172,71,0.3)" }}>
        <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="#ffffff">
          <path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z" />
        </svg>
      </div>
    );
  }

  if (n() === "instagram" || n().includes("instagram")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "linear-gradient(45deg, #f09433 0%, #e6683c 25%, #dc2743 50%, #cc2366 75%, #bc1888 100%)", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(220,39,67,0.3)" }}>
        <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
        </svg>
      </div>
    );
  }

  if (n() === "imessage" || n().includes("imessage") || n().includes("bluebubbles")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#34C759", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(52,199,89,0.3)" }}>
        <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="#ffffff">
          <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z" />
        </svg>
      </div>
    );
  }

  if (n() === "homeassistant" || n().includes("homeassistant")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#18BCF2", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(24,188,242,0.3)" }}>
        <svg width={s() * 0.6} height={s() * 0.6} viewBox="0 0 24 24" fill="#ffffff">
          <path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" />
        </svg>
      </div>
    );
  }

  // Integrations & Developer Bridges
  if (n() === "github" || n().includes("github")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#161b22", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.08)" }}>
        <svg width={s() * 0.62} height={s() * 0.62} viewBox="0 0 24 24" fill="#ffffff">
          <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
        </svg>
      </div>
    );
  }

  if (n() === "linear" || n().includes("linear")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#5E6AD2", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(94,106,210,0.3)" }}>
        <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="#ffffff">
          <path d="M3 13.5L13.5 3H21L3 21v-7.5zM21 10.5L10.5 21H3L21 3v7.5z" />
        </svg>
      </div>
    );
  }

  if (n() === "notion" || n().includes("notion")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#000000", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.12)" }}>
        <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="#ffffff">
          <path d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.093-.373L18.15 2.107c-.466-.373-.933-.607-1.726-.513L3.712 2.76c-.466.047-.56.327-.373.56zm.56 4.34v12.274c0 .84.42 1.167 1.353 1.12l14.288-.84c.933-.046 1.167-.56 1.167-1.307V7.615c0-.747-.327-1.12-1.073-1.074l-14.615.84c-.747.047-1.12.467-1.12 1.167zm12.368.607c.047.373 0 .746-.373.793l-.84.14v8.353c-.56.373-1.027.607-1.587.607-.84 0-1.073-.28-1.726-1.12l-4.76-7.468v7.094l1.353.327c.373.093.373.466.373.84 0 .373-.187.42-.56.42l-2.8-.187c-.373 0-.467-.187-.467-.42 0-.374.094-.747.467-.84l1.027-.233V9.855l-1.167-.187c-.373-.093-.42-.42-.42-.746s.233-.42.607-.42l3.033.187 4.9 7.421V9.808l-1.073-.14c-.373-.047-.42-.373-.42-.747 0-.373.233-.42.607-.42l2.846.187c.373 0 .42.233.42.467z" />
        </svg>
      </div>
    );
  }

  if (n() === "obsidian" || n().includes("obsidian")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#7C3AED", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(124,58,237,0.3)" }}>
        <svg width={s() * 0.6} height={s() * 0.6} viewBox="0 0 24 24" fill="#ffffff">
          <polygon points="12 2 2 8.5 4.5 19 12 22 19.5 19 22 8.5 12 2" />
        </svg>
      </div>
    );
  }

  if (n() === "gmail" || n().includes("gmail")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#ffffff", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.2)" }}>
        <svg width={s() * 0.6} height={s() * 0.6} viewBox="0 0 24 24">
          <path d="M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.268H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.91 1.528-1.145C21.69 2.28 24 3.434 24 5.457z" fill="#EA4335" />
        </svg>
      </div>
    );
  }

  if (n() === "calendar" || n().includes("calendar")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#ffffff", display: "flex", "flex-direction": "column", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.2)", overflow: "hidden" }}>
        <div style={{ background: "#4285F4", width: "100%", height: "8px", "margin-top": "-3px" }} />
        <span style={{ "font-size": "13.5px", "font-weight": "800", color: "#4285F4", "line-height": "1", "margin-top": "3px" }}>31</span>
      </div>
    );
  }

  if (n() === "n8n" || n().includes("n8n")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#EA4B71", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(234,75,113,0.3)" }}>
        <svg width={s() * 0.6} height={s() * 0.6} viewBox="0 0 24 24" fill="#ffffff">
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="7" r="3" />
          <circle cx="18" cy="17" r="3" />
          <line x1="9" y1="12" x2="15" y2="7" stroke="#ffffff" stroke-width="2" />
          <line x1="9" y1="12" x2="15" y2="17" stroke="#ffffff" stroke-width="2" />
        </svg>
      </div>
    );
  }

  if (n() === "spotify" || n().includes("spotify")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#1ED760", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(30,215,96,0.3)" }}>
        <svg width={s() * 0.6} height={s() * 0.6} viewBox="0 0 24 24" fill="#000000">
          <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
        </svg>
      </div>
    );
  }

  // Web & Automation
  if (n() === "playwright" || n().includes("playwright")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#2EAD33", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(46,173,51,0.3)" }}>
        <svg width={s() * 0.6} height={s() * 0.6} viewBox="0 0 24 24" fill="#ffffff">
          <circle cx="8" cy="12" r="5" fill="#45BA4B" />
          <circle cx="16" cy="12" r="5" fill="#E23636" />
        </svg>
      </div>
    );
  }

  if (n() === "chrome" || n().includes("cdp")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#1a1f2c", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(66,133,244,0.3)" }}>
        <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#4285F4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10" />
          <circle cx="12" cy="12" r="4" />
          <line x1="21.17" y1="8" x2="12" y2="8" />
          <line x1="3.95" y1="6.06" x2="8.54" y2="14" />
          <line x1="10.88" y1="21.94" x2="15.46" y2="14" />
        </svg>
      </div>
    );
  }

  if (n() === "search" || n().includes("search") || n().includes("exa") || n().includes("firecrawl")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#0ea5e9", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(14,165,233,0.3)" }}>
        <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      </div>
    );
  }

  // MCP Servers & Infrastructure
  if (n() === "filesystem" || n().includes("filesystem")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#1b212c", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(88,166,255,0.2)" }}>
        <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#58a6ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
        </svg>
      </div>
    );
  }

  if (n() === "postgres" || n().includes("postgres") || n().includes("mcp")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#336791", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(51,103,145,0.3)" }}>
        <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <ellipse cx="12" cy="5" rx="9" ry="3" />
          <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
          <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
        </svg>
      </div>
    );
  }

  if (n() === "sqlite" || n().includes("sqlite")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#003B57", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(0,180,255,0.2)" }}>
        <span style={{ "font-size": "9.5px", "font-weight": "800", color: "#00b4d8", "letter-spacing": "0.3px", "font-family": "system-ui, sans-serif" }}>SQL</span>
      </div>
    );
  }

  // Memory & Guardians
  if (n() === "memory" || n().includes("memory")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#6366f1", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(99,102,241,0.3)" }}>
        <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <rect x="9" y="9" width="6" height="6" />
          <line x1="9" y1="1" x2="9" y2="4" />
          <line x1="15" y1="1" x2="15" y2="4" />
          <line x1="9" y1="20" x2="9" y2="23" />
          <line x1="15" y1="20" x2="15" y2="23" />
          <line x1="20" y1="9" x2="23" y2="9" />
          <line x1="20" y1="14" x2="23" y2="14" />
          <line x1="1" y1="9" x2="4" y2="9" />
          <line x1="1" y1="14" x2="4" y2="14" />
        </svg>
      </div>
    );
  }

  if (n() === "security" || n().includes("guardian") || n().includes("secrets")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#d97706", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(217,119,6,0.3)" }}>
        <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      </div>
    );
  }

  // Isometric skill cube mark
  if (n() === "skill-cube" || n().includes("skill")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#16181e", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.06)" }}>
        <svg width={s() * 0.65} height={s() * 0.65} viewBox="0 0 28 28" fill="none">
          <path d="M14 3L24 8.5L14 14L4 8.5L14 3Z" fill="url(#cube-top-real)" />
          <path d="M4 8.5L14 14V25L4 19.5V8.5Z" fill="url(#cube-left-real)" />
          <path d="M14 14L24 8.5V19.5L14 25V14Z" fill="url(#cube-right-real)" />
          <defs>
            <linearGradient id="cube-top-real" x1="4" y1="3" x2="24" y2="14" gradientUnits="userSpaceOnUse">
              <stop stop-color="#FFD166" />
              <stop offset="1" stop-color="#F78C6C" />
            </linearGradient>
            <linearGradient id="cube-left-real" x1="4" y1="8.5" x2="14" y2="25" gradientUnits="userSpaceOnUse">
              <stop stop-color="#EF476F" />
              <stop offset="1" stop-color="#B5179E" />
            </linearGradient>
            <linearGradient id="cube-right-real" x1="14" y1="14" x2="24" y2="25" gradientUnits="userSpaceOnUse">
              <stop stop-color="#7209B7" />
              <stop offset="1" stop-color="#3A0CA3" />
            </linearGradient>
          </defs>
        </svg>
      </div>
    );
  }

  // Terminal / Computer use chip
  if (n() === "terminal-chip" || n().includes("terminal") || n().includes("cli")) {
    return (
      <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#13161c", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.08)" }}>
        <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#79c0ff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="4 17 10 11 4 5" />
          <line x1="12" y1="19" x2="20" y2="19" />
        </svg>
      </div>
    );
  }

  // Default fallback icon
  return (
    <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#161b22", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.08)" }}>
      <svg width={s() * 0.55} height={s() * 0.55} viewBox="0 0 24 24" fill="none" stroke="#8b949e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
      </svg>
    </div>
  );
}

export { BrandIcon as CodexBrandIcon };
