import {
  Outlet,
  Link,
  createRootRoute,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";
import { toast } from "sonner";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from "@/components/ui/sonner";
import { initThemeListener } from "@/lib/theme";
import { I18nProvider, useTranslation } from "@/lib/i18n";

function NotFoundComponent() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">{t.errors.notFoundTitle}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t.errors.notFoundDesc}</p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t.errors.goHome}
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  const { t } = useTranslation();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {t.errors.errorBoundaryTitle}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">{t.errors.errorBoundaryDesc}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t.errors.tryAgain}
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            {t.errors.goHome}
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "MoodBite — Cook Your Vibe With What You Have" },
      {
        name: "description",
        content:
          "Turn your real fridge and pantry inventory into tailored 1-pan, weeknight, or chef-level meals and 3-night plans.",
      },
      { name: "theme-color", content: "#fbfaf8" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: "MoodBite" },
      { property: "og:type", content: "website" },
      { property: "og:title", content: "MoodBite — Cook Your Vibe With What You Have" },
      {
        property: "og:description",
        content:
          "Turn your real fridge and pantry inventory into tailored 1-pan, weeknight, or chef-level meals and 3-night plans.",
      },
      { property: "og:image", content: "/og-image.png" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "MoodBite — Cook Your Vibe With What You Have" },
      {
        name: "twitter:description",
        content:
          "Turn your real fridge and pantry inventory into tailored 1-pan, weeknight, or chef-level meals and 3-night plans.",
      },
      { name: "twitter:image", content: "/og-image.png" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&family=Inter:wght@400;500;600&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;0,6..72,700;1,6..72,400;1,6..72,500;1,6..72,600;1,6..72,700&display=swap",
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/manifest.json" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var r=localStorage.getItem("moodbite_prefs");var t="system";var l=localStorage.getItem("moodbite_lang");if(r){var p=JSON.parse(r);if(p.themePreference)t=p.themePreference;if(!l&&p.language)l=p.language;}if(l==="en"||l==="ru"||l==="de"){document.documentElement.lang=l;}var isDark=t==="dark"||(t==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);if(isDark){document.documentElement.classList.add("dark");}else{document.documentElement.classList.remove("dark");}var meta=document.querySelector('meta[name="theme-color"]');if(meta){meta.setAttribute("content",isDark?"#1c1917":"#fbfaf8");}if(window.MoodBiteNativeTheme&&window.MoodBiteNativeTheme.setDarkTheme){window.MoodBiteNativeTheme.setDarkTheme(isDark);}}catch(e){}})();`,
          }}
        />
      </head>
      <body>
        <I18nProvider>{children}</I18nProvider>
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const lastByokToastRef = useRef<number>(0);
  const { t } = useTranslation();

  useEffect(() => {
    const onByokError = (e: Event) => {
      const now = Date.now();
      if (now - lastByokToastRef.current < 3000) return;
      lastByokToastRef.current = now;
      const detail = (e as CustomEvent<{ message?: string }>).detail;
      const reason = detail?.message ? ` (${detail.message})` : "";
      toast.error(`${t.settings.byokRuntimeErrorToast}${reason}`);
    };
    window.addEventListener("moodbite-byok-error", onByokError);
    return () => {
      window.removeEventListener("moodbite-byok-error", onByokError);
    };
  }, [t.settings.byokRuntimeErrorToast]);

  useEffect(() => {
    // Enable iOS Safari :active pseudo-class state on touch interactions
    const enableTouchActive = () => {};
    window.addEventListener("touchstart", enableTouchActive, { passive: true });
    return () => {
      window.removeEventListener("touchstart", enableTouchActive);
    };
  }, []);

  useEffect(() => {
    // Listen for OS theme shifts and sync current theme
    const cleanupTheme = initThemeListener();
    return cleanupTheme;
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !import.meta.env.PROD || !("serviceWorker" in navigator)) {
      return;
    }
    const win = window as Window & { Capacitor?: { isNativePlatform?: () => boolean } };
    if (win.Capacitor?.isNativePlatform?.()) return;
    const isSecureOrigin =
      window.location.protocol === "https:" ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (!isSecureOrigin) return;
    void navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  return (
    <>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      <Toaster
        richColors
        position="top-center"
        swipeDirections={["top", "left", "right"]}
        style={{ zIndex: 99999 }}
        offset="max(2rem, env(safe-area-inset-top, 36px))"
      />
    </>
  );
}
