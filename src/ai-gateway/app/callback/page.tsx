"use client";

import { asErrorLike } from '../../../utils/errorLike';
import { useTranslations } from "next-intl";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { clientLogger } from '@/shared/utils/clientLogger';

/**
 * OAuth Callback Page Content
 */
function CallbackContent() {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState("processing");
  const t = useTranslations("auth");

  useEffect(() => {
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const error = searchParams.get("error");
    const errorDescription = searchParams.get("error_description");

    const callbackData = {
      code,
      state,
      error,
      errorDescription,
      fullUrl: window.location.href,
    };

    let sent = false;

    // Check if this callback is from expected origin/port
    const expectedOrigins = [
      window.location.origin, // Same origin (for most providers)
      "http://localhost:1455", // Codex specific port
    ];
    let storageCleanupTimer: number | undefined;

    // Method 1: postMessage to opener (popup mode)
    if (window.opener) {
      try {
        for (const targetOrigin of Array.from(new Set(expectedOrigins))) {
          window.opener.postMessage({ type: "oauth_callback", data: callbackData }, targetOrigin);
        }
        sent = true;
      } catch (error: unknown) { const err = asErrorLike(error); clientLogger.info("postMessage failed:", err);
      }
    }

    // Method 2: BroadcastChannel (same origin tabs)
    try {
      const channel = new BroadcastChannel("oauth_callback");
      channel.postMessage(callbackData);
      channel.close();
      sent = true;
    } catch (error: unknown) { const err = asErrorLike(error); clientLogger.info("BroadcastChannel failed:", err);
    }

    // Method 3: localStorage event (fallback)
    try {
      localStorage.setItem(
        "oauth_callback",
        JSON.stringify({ ...callbackData, timestamp: Date.now() })
      );
      storageCleanupTimer = window.setTimeout(() => {
        try {
          localStorage.removeItem("oauth_callback");
        } catch (error: unknown) { clientLogger.debug('Ignore unavailable storage.', error); }
      }, 30000);
      sent = true;
    } catch (error: unknown) { const err = asErrorLike(error); clientLogger.info("localStorage failed:", err);
    }

    if (sent && (code || error)) {
      // Use setTimeout to avoid synchronous setState in effect
      setTimeout(() => {
        // Only auto-close if opened as popup (has opener) — remote access keeps tab open
        if (window.opener) {
          setStatus("success");
          setTimeout(() => {
            window.close();
            // If can't close (not a popup), show success message
            setTimeout(() => setStatus("done"), 500);
          }, 1500);
        } else {
          // Opened as new tab (remote access) — show URL for manual copy
          setStatus("done");
        }
      }, 0);
    } else {
      setTimeout(() => setStatus("manual"), 0);
    }

    return () => {
      if (storageCleanupTimer) window.clearTimeout(storageCleanupTimer);
      try {
        localStorage.removeItem("oauth_callback");
      } catch (error: unknown) { clientLogger.debug('Ignore unavailable storage.', error); }
    };
  }, [searchParams]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg">
      <div className="text-center p-8 max-w-md">
        {status === "processing" && (
          <>
            <div className="size-16 mx-auto mb-4 rounded-full bg-primary/10 flex items-center justify-center">
              <span className="material-symbols-outlined text-3xl text-primary animate-spin">
                progress_activity
              </span>
            </div>
            <h1 className="text-xl font-semibold mb-2">{t("processing")}</h1>
            <p className="text-text-muted">{t("pleaseWait")}</p>
          </>
        )}

        {(status === "success" || status === "done") && (
          <>
            <div className="size-16 mx-auto mb-4 rounded-full bg-success/10 dark:bg-success/30 flex items-center justify-center">
              <span className="material-symbols-outlined text-3xl text-success">
                check_circle
              </span>
            </div>
            <h1 className="text-xl font-semibold mb-2">{t("authSuccess")}</h1>
            <p className="text-text-muted">
              {status === "success" ? t("windowWillClose") : t("closeTabNow")}
            </p>
          </>
        )}

        {status === "manual" && (
          <>
            <div className="size-16 mx-auto mb-4 rounded-full bg-warning/10 dark:bg-warning/30 flex items-center justify-center">
              <span className="material-symbols-outlined text-3xl text-warning">info</span>
            </div>
            <h1 className="text-xl font-semibold mb-2">{t("copyUrl")}</h1>
            <p className="text-text-muted mb-4">{t("copyUrlManual")}</p>
            <div className="bg-surface border border-border rounded-lg p-3 text-left">
              <code className="text-xs break-all">
                {typeof window !== "undefined" ? window.location.href : ""}
              </code>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * OAuth Callback Page
 * Receives callback from OAuth providers and sends data back via multiple methods
 */
export default function CallbackPage() {
  const t = useTranslations("auth");
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-bg">
          <div className="text-center p-8">
            <div className="size-16 mx-auto mb-4 rounded-full bg-primary/10 flex items-center justify-center">
              <span className="material-symbols-outlined text-3xl text-primary animate-spin">
                progress_activity
              </span>
            </div>
            <p className="text-text-muted">{t("loading")}</p>
          </div>
        </div>
      }
    >
      <CallbackContent />
    </Suspense>
  );
}
