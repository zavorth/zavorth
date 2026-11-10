import type { JSX } from "solid-js";

export interface BrandIconProps {
  name: string;
  size?: number;
}

export function CodexBrandIcon(props: BrandIconProps): JSX.Element {
  const s = () => props.size ?? 36;

  switch (props.name) {
    case "github":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#161b22", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.08)" }}>
          <svg width={s() * 0.62} height={s() * 0.62} viewBox="0 0 24 24" fill="#ffffff">
            <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
          </svg>
        </div>
      );

    case "supabase":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#1c1c1c", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.08)" }}>
          <svg width={s() * 0.6} height={s() * 0.6} viewBox="0 0 24 24" fill="none">
            <path d="M12.92 2.12c-.52-.8-1.74-.44-1.74.53v8.83H3.63c-.93 0-1.42 1.1-.8 1.78l8.25 9.62c.52.8 1.74.44 1.74-.53v-8.83h7.55c.93 0 1.42-1.1.8-1.78L12.92 2.12z" fill="#3ECF8E" />
          </svg>
        </div>
      );

    case "health":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#211516", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,60,60,0.18)" }}>
          <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="#FF3B30">
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
          </svg>
        </div>
      );

    case "remote-desktop":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#141414", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.1)" }}>
          <span style={{ "font-size": "13px", "font-weight": "800", color: "#f0f6fc", "letter-spacing": "-0.5px", "font-family": "system-ui, sans-serif" }}>DC</span>
        </div>
      );

    case "icloud-mail":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "linear-gradient(135deg, #288BF7 0%, #0066DF 100%)", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(0,102,223,0.3)" }}>
          <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
            <polyline points="22,6 12,13 2,6" />
          </svg>
        </div>
      );

    case "icloud-calendar":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#ffffff", display: "flex", "flex-direction": "column", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.2)", overflow: "hidden" }}>
          <div style={{ background: "#FF3B30", width: "100%", height: "9px", "margin-top": "-3px" }} />
          <span style={{ "font-size": "7px", "font-weight": "700", color: "#FF3B30", "text-transform": "uppercase", "line-height": "1", "margin-top": "2px" }}>TUE</span>
          <span style={{ "font-size": "14px", "font-weight": "700", color: "#1c1c1e", "line-height": "1" }}>1</span>
        </div>
      );

    case "elevenlabs":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#0a0a0a", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.12)" }}>
          <div style={{ display: "flex", gap: "3px", "align-items": "center", height: "16px" }}>
            <div style={{ width: "3.5px", height: "16px", background: "#ffffff", "border-radius": "1px" }} />
            <div style={{ width: "3.5px", height: "16px", background: "#ffffff", "border-radius": "1px" }} />
          </div>
        </div>
      );

    case "tripsy":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#FF9500", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(255,149,0,0.3)" }}>
          <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
            <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
          </svg>
        </div>
      );

    case "sonos":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#000000", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.12)" }}>
          <span style={{ "font-size": "8.5px", "font-weight": "800", color: "#ffffff", "letter-spacing": "0.6px", "font-family": "system-ui, sans-serif" }}>SONOS</span>
        </div>
      );

    case "hevy":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#0a0a0a", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.12)" }}>
          <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="6" y1="5" x2="6" y2="19" />
            <line x1="18" y1="5" x2="18" y2="19" />
            <line x1="6" y1="12" x2="18" y2="12" />
            <circle cx="6" cy="12" r="3" />
            <circle cx="18" cy="12" r="3" />
          </svg>
        </div>
      );

    case "dropbox":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#0061FF", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(0,97,255,0.3)" }}>
          <svg width={s() * 0.6} height={s() * 0.6} viewBox="0 0 24 24" fill="#ffffff">
            <path d="M6 2l6 4-6 4-6-4 6-4zm12 0l6 4-6 4-6-4 6-4zM0 14l6-4 6 4-6 4-6-4zm18-4l6 4-6 4-6-4 6-4zM6 19.3l6-4 6 4-6 4-6-4z" />
          </svg>
        </div>
      );

    case "hubspot":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#FF7A59", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(255,122,89,0.3)" }}>
          <svg width={s() * 0.6} height={s() * 0.6} viewBox="0 0 24 24" fill="#ffffff">
            <path d="M18.8 8.4V5.9c.9-.4 1.5-1.3 1.5-2.3 0-1.4-1.1-2.5-2.5-2.5s-2.5 1.1-2.5 2.5c0 1 .6 1.9 1.5 2.3v2.5c-1.4.3-2.6 1.1-3.3 2.2L7.3 6.9c.1-.3.2-.6.2-1 0-1.7-1.4-3.1-3.1-3.1S1.3 4.2 1.3 5.9s1.4 3.1 3.1 3.1c.4 0 .8-.1 1.1-.2l6.2 3.8c-.5.8-.8 1.8-.8 2.8 0 1.3.5 2.5 1.3 3.4l-2 2c-.3-.1-.6-.2-.9-.2-1.4 0-2.5 1.1-2.5 2.5s1.1 2.5 2.5 2.5 2.5-1.1 2.5-2.5c0-.4-.1-.8-.2-1.1l2-2c.9.6 1.9.9 3 .9 3 0 5.5-2.5 5.5-5.5s-2.5-5.5-5.5-5.5h-.7c.3-.5.7-.9 1.2-1.2l-.7-.4zM15.3 18.4c-1.7 0-3-1.3-3-3s1.3-3 3-3 3 1.3 3 3-1.3 3-3 3z" />
          </svg>
        </div>
      );

    case "stripe":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#635BFF", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(99,91,255,0.3)" }}>
          <svg width={s() * 0.55} height={s() * 0.55} viewBox="0 0 24 24" fill="#ffffff">
            <path d="M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.97 15.65.418 12.87.418 7.37.418 3.518 3.328 3.518 7.575c0 4.14 2.83 5.753 6.643 7.159 2.459.916 3.312 1.547 3.312 2.548 0 .984-.872 1.516-2.28 1.516-2.19 0-4.996-1.026-6.937-2.072l-.89 5.584c2.08 1.054 5.253 1.706 8.358 1.706 5.86 0 9.876-2.827 9.876-7.37 0-4.14-2.73-5.754-7.624-7.496z" />
          </svg>
        </div>
      );

    case "canva":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "linear-gradient(135deg, #00C4CC 0%, #7D2AE8 100%)", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(125,42,232,0.3)" }}>
          <span style={{ "font-size": "19px", "font-weight": "800", color: "#ffffff", "font-family": "Georgia, serif", "font-style": "italic", "line-height": "1", "margin-top": "-2px" }}>C</span>
        </div>
      );

    case "gusto":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#211616", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(244,106,85,0.2)" }}>
          <span style={{ "font-size": "18px", "font-weight": "800", color: "#F46A55", "font-family": "system-ui, sans-serif", "line-height": "1" }}>g</span>
        </div>
      );

    case "chatgpt-ads":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#10a37f", display: "flex", "align-items": "center", "justify-content": "center" }}>
          <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="#ffffff">
            <path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.259 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7466-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1683a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4947zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464z" />
          </svg>
        </div>
      );

    case "notion":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#000000", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.12)" }}>
          <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="#ffffff">
            <path d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.093-.373L18.15 2.107c-.466-.373-.933-.607-1.726-.513L3.712 2.76c-.466.047-.56.327-.373.56zm.56 4.34v12.274c0 .84.42 1.167 1.353 1.12l14.288-.84c.933-.046 1.167-.56 1.167-1.307V7.615c0-.747-.327-1.12-1.073-1.074l-14.615.84c-.747.047-1.12.467-1.12 1.167zm12.368.607c.047.373 0 .746-.373.793l-.84.14v8.353c-.56.373-1.027.607-1.587.607-.84 0-1.073-.28-1.726-1.12l-4.76-7.468v7.094l1.353.327c.373.093.373.466.373.84 0 .373-.187.42-.56.42l-2.8-.187c-.373 0-.467-.187-.467-.42 0-.374.094-.747.467-.84l1.027-.233V9.855l-1.167-.187c-.373-.093-.42-.42-.42-.746s.233-.42.607-.42l3.033.187 4.9 7.421V9.808l-1.073-.14c-.373-.047-.42-.373-.42-.747 0-.373.233-.42.607-.42l2.846.187c.373 0 .42.233.42.467z" />
          </svg>
        </div>
      );

    case "google-calendar":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#ffffff", display: "flex", "flex-direction": "column", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.2)", overflow: "hidden" }}>
          <div style={{ background: "#4285F4", width: "100%", height: "8px", "margin-top": "-3px" }} />
          <span style={{ "font-size": "13.5px", "font-weight": "800", color: "#4285F4", "line-height": "1", "margin-top": "3px" }}>31</span>
        </div>
      );

    case "telegram":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#229ED9", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(34,158,217,0.3)" }}>
          <svg width={s() * 0.6} height={s() * 0.6} viewBox="0 0 24 24" fill="#ffffff">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.75-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z" />
          </svg>
        </div>
      );

    case "discord":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#5865F2", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(88,101,242,0.3)" }}>
          <svg width={s() * 0.6} height={s() * 0.6} viewBox="0 0 24 24" fill="#ffffff">
            <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.929 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.893.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
          </svg>
        </div>
      );

    case "slack":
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

    case "whatsapp":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#25D366", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(37,211,102,0.3)" }}>
          <svg width={s() * 0.6} height={s() * 0.6} viewBox="0 0 24 24" fill="#ffffff">
            <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91C2.13 13.66 2.59 15.36 3.45 16.86L2.05 22L7.3 20.62C8.75 21.41 10.38 21.83 12.04 21.83C17.5 21.83 21.95 17.38 21.95 11.92C21.95 9.27 20.92 6.78 19.05 4.91C17.18 3.03 14.69 2 12.04 2M12.05 3.67C14.25 3.67 16.31 4.53 17.87 6.09C19.42 7.65 20.28 9.72 20.28 11.92C20.28 16.46 16.58 20.15 12.04 20.15C10.56 20.15 9.11 19.76 7.85 19L7.55 18.83L4.43 19.65L5.26 16.61L5.06 16.29C4.24 15 3.8 13.47 3.8 11.91C3.81 7.37 7.5 3.67 12.05 3.67M9.04 6.7C8.84 6.7 8.52 6.77 8.25 7.07C7.97 7.37 7.21 8.09 7.21 9.54C7.21 11 8.27 12.4 8.42 12.6C8.57 12.8 10.45 15.7 13.34 16.95C14.03 17.25 14.56 17.43 14.98 17.56C15.67 17.78 16.3 17.75 16.79 17.68C17.34 17.6 18.48 16.99 18.72 16.32C18.96 15.65 18.96 15.07 18.89 14.96C18.81 14.84 18.61 14.77 18.31 14.62C18.01 14.47 16.54 13.75 16.27 13.65C16 13.55 15.8 13.5 15.6 13.8C15.4 14.1 14.83 14.77 14.66 14.96C14.48 15.16 14.31 15.18 14.01 15.03C13.71 14.88 12.75 14.57 11.62 13.56C10.74 12.77 10.14 11.8 9.97 11.5C9.8 11.2 9.95 11.04 10.1 10.89C10.24 10.75 10.41 10.53 10.56 10.36C10.71 10.18 10.76 10.06 10.86 9.86C10.96 9.66 10.91 9.48 10.84 9.33C10.76 9.18 10.19 7.78 9.95 7.22C9.72 6.67 9.48 6.75 9.31 6.74C9.15 6.73 9 6.7 9.04 6.7Z" />
          </svg>
        </div>
      );

    case "postgres":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#336791", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(51,103,145,0.3)" }}>
          <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <ellipse cx="12" cy="5" rx="9" ry="3" />
            <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
            <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
          </svg>
        </div>
      );

    case "sqlite":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#003B57", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(0,180,255,0.2)" }}>
          <span style={{ "font-size": "9.5px", "font-weight": "800", color: "#00b4d8", "letter-spacing": "0.3px", "font-family": "system-ui, sans-serif" }}>SQL</span>
        </div>
      );

    case "puppeteer":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#00D8A2", display: "flex", "align-items": "center", "justify-content": "center", "box-shadow": "0 2px 6px rgba(0,216,162,0.3)" }}>
          <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#003628" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="2" y1="12" x2="22" y2="12" />
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
          </svg>
        </div>
      );

    case "filesystem":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#1b212c", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.08)" }}>
          <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#58a6ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
          </svg>
        </div>
      );

    // Official Codex 3D Isometric Skill Cube (Exact match to Frame 05!)
    case "skill-cube":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#16181e", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.06)" }}>
          <svg width={s() * 0.65} height={s() * 0.65} viewBox="0 0 28 28" fill="none">
            {/* Top facet - Warm pastel peach / orange */}
            <path d="M14 3L24 8.5L14 14L4 8.5L14 3Z" fill="url(#cube-top)" />
            {/* Left facet - Soft pastel pink / magenta */}
            <path d="M4 8.5L14 14V25L4 19.5V8.5Z" fill="url(#cube-left)" />
            {/* Right facet - Radiant purple / violet */}
            <path d="M14 14L24 8.5V19.5L14 25V14Z" fill="url(#cube-right)" />
            <defs>
              <linearGradient id="cube-top" x1="4" y1="3" x2="24" y2="14" gradientUnits="userSpaceOnUse">
                <stop stop-color="#FFD166" />
                <stop offset="1" stop-color="#F78C6C" />
              </linearGradient>
              <linearGradient id="cube-left" x1="4" y1="8.5" x2="14" y2="25" gradientUnits="userSpaceOnUse">
                <stop stop-color="#EF476F" />
                <stop offset="1" stop-color="#B5179E" />
              </linearGradient>
              <linearGradient id="cube-right" x1="14" y1="14" x2="24" y2="25" gradientUnits="userSpaceOnUse">
                <stop stop-color="#7209B7" />
                <stop offset="1" stop-color="#3A0CA3" />
              </linearGradient>
            </defs>
          </svg>
        </div>
      );

    // Terminal / Computer use chip
    case "terminal-chip":
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#13161c", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.08)" }}>
          <svg width={s() * 0.58} height={s() * 0.58} viewBox="0 0 24 24" fill="none" stroke="#79c0ff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="4 17 10 11 4 5" />
            <line x1="12" y1="19" x2="20" y2="19" />
          </svg>
        </div>
      );

    default:
      return (
        <div style={{ width: `${s()}px`, height: `${s()}px`, "border-radius": "8px", background: "#161b22", display: "flex", "align-items": "center", "justify-content": "center", border: "1px solid rgba(255,255,255,0.08)" }}>
          <svg width={s() * 0.55} height={s() * 0.55} viewBox="0 0 24 24" fill="none" stroke="#8b949e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          </svg>
        </div>
      );
  }
}
