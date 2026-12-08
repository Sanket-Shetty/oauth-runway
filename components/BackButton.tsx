"use client";
import { useRouter } from "next/navigation";

/** Goes back one page when the visitor came from this site; otherwise to `fallback`. */
export default function BackButton({ fallback = "/", label = "Back", className = "btn sm ghost back-btn" }: { fallback?: string; label?: string; className?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        const internal = typeof document !== "undefined" && document.referrer.startsWith(window.location.origin);
        if (internal && window.history.length > 1) router.back();
        else router.push(fallback);
      }}
    >
      <span aria-hidden>←</span> {label}
    </button>
  );
}
