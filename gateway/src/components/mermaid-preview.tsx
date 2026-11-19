"use client";

import mermaid from "mermaid";
import { useEffect, useId, useRef, useState } from "react";

let mermaidInitialized = false;

export function MermaidPreview({ source }: { source: string | null }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const reactId = useId().replace(/:/g, "");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!source?.trim()) {
      setErr(null);
      if (containerRef.current) containerRef.current.innerHTML = "";
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        if (!mermaidInitialized) {
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: "loose",
            theme:
              typeof document !== "undefined" &&
              document.documentElement.classList.contains("dark")
                ? "dark"
                : "default",
          });
          mermaidInitialized = true;
        }
        const renderId = `mmd-${reactId}-${Date.now()}`;
        const { svg } = await mermaid.render(renderId, source);
        if (cancelled || !containerRef.current) return;
        containerRef.current.innerHTML = svg;
        setErr(null);
      } catch (e) {
        if (!cancelled) {
          setErr(e instanceof Error ? e.message : String(e));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [source, reactId]);

  if (!source?.trim()) {
    return <p className="text-sm text-zinc-500">No diagram source.</p>;
  }
  if (err) {
    return <p className="text-sm text-red-600 dark:text-red-400">{err}</p>;
  }
  return (
    <div
      ref={containerRef}
      className="overflow-auto rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950"
    />
  );
}
