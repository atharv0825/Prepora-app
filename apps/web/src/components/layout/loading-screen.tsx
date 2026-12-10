import { preporaLoaderHtml } from "@/lib/loader/prepora-loader-html";

// The Prepora loader (lib/loader/prepora-loader-html.ts) for the signed-in app's loading states.
// It runs in a same-origin iframe; data-theme="app" makes it follow the student's light or dark
// mode. The landing page uses it as its intro instead (components/landing/intro-splash.tsx).

function LoaderFrame({ transparent, className }: { transparent?: boolean; className: string }) {
  return (
    <iframe
      title="Loading Prepora"
      srcDoc={preporaLoaderHtml}
      data-theme="app"
      data-transparent={transparent ? "" : undefined}
      tabIndex={-1}
      className={`w-full border-0 bg-transparent ${className}`}
    />
  );
}

/** First load of the app, before its header exists: covers the whole screen. */
export function LoadingScreen() {
  return (
    <div role="status" aria-label="Loading Prepora" className="fixed inset-0 z-[60] bg-background">
      <LoaderFrame className="h-full" />
    </div>
  );
}

/** Moving between pages inside the app: fills the page area, the header and nav stay visible. */
export function PageLoading() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-1 flex-col">
      <LoaderFrame transparent className="min-h-[60vh] flex-1" />
    </div>
  );
}
