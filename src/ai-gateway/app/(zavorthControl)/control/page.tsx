import { ZavorthControlShell } from "./ZavorthControlShell";
import Script from "next/script";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * /control — the Zavorth Studio cockpit.
 *
 * FASE 2: renders the React cockpit DIRECTLY. The Vite shell SPA, its
 * fs-read asset injection (ControlPageAssets) and the duplicated shell
 * source extraction (zavorthControlSource) are demolished — the cockpit's
 * design-system styles live at /zavorth-control-ui/styles and load as plain
 * links. Zero fs reads, zero SPA intermediation.
 */

const UI_STYLES_PATH = "/zavorth-control-ui/styles";

function ControlPageStyles() {
  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link
        href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap"
        rel="stylesheet"
      />
      <link rel="stylesheet" href={`${UI_STYLES_PATH}/base.css`} />
      <link rel="stylesheet" href={`${UI_STYLES_PATH}/layout.css?v=20260519-platform`} />
      <link rel="stylesheet" href={`${UI_STYLES_PATH}/components.css`} />
      <link rel="stylesheet" href={`${UI_STYLES_PATH}/chat.css?v=20260528-functional-polish`} />
      <link rel="stylesheet" href={`${UI_STYLES_PATH}/pages.css?v=20260528-functional-polish`} />
      <link rel="stylesheet" href={`${UI_STYLES_PATH}/overlays.css?v=20260528-functional-polish`} />
      <link
        rel="stylesheet"
        href="https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/themes/prism-tomorrow.min.css"
      />
      <link rel="icon" type="image/svg+xml" href="/zavorth-control-ui/assets/zavorth-icon.svg" />
      <Script
        id="zavorth-control-theme"
        strategy="beforeInteractive"
        dangerouslySetInnerHTML={{ __html: `document.documentElement.setAttribute("data-theme", "zavorth");` }}
      />
      <Script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js" strategy="afterInteractive" />
      <Script src="https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/prism.min.js" strategy="afterInteractive" />
      <Script src="https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/components/prism-javascript.min.js" strategy="afterInteractive" />
      <Script src="https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/components/prism-typescript.min.js" strategy="afterInteractive" />
      <Script src="https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/components/prism-bash.min.js" strategy="afterInteractive" />
      <Script src="https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/components/prism-json.min.js" strategy="afterInteractive" />
    </>
  );
}

export default function ControlPage() {
  return (
    <>
      <ControlPageStyles />
      <ZavorthControlShell />
    </>
  );
}
