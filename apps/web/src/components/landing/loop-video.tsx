import { cn } from "@prepora/ui/lib/utils";

/**
 * Muted, looping, inline video for decoration (served from public/videos). Hidden for people who
 * ask for reduced motion. `preload="metadata"` keeps it from competing with the page's text.
 */
export function LoopVideo({ src, className }: { src: string; className?: string }) {
  return (
    <video
      aria-hidden
      autoPlay
      muted
      loop
      playsInline
      preload="metadata"
      className={cn("object-cover motion-reduce:hidden", className)}
    >
      <source src={src} type="video/mp4" />
    </video>
  );
}
