import type { MetadataRoute } from "next";

// M11-F3: the web app manifest (installable on Android, desktop Chrome and Edge; iOS uses the
// apple-touch-icon from the root layout). Icons are made from public/logo.png.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app",
    name: "Prepora — IELTS practice with AI feedback",
    short_name: "Prepora",
    description: "Practise IELTS Speaking, Writing, Reading and Listening with instant AI band scores.",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#0ea366",
    categories: ["education"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
