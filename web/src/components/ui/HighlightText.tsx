import { splitHighlightSegments } from "@/lib/scoring";

export function HighlightText({
  text,
  keywords,
  fallback = "-",
}: {
  text: string | null | undefined;
  keywords: string[];
  fallback?: string;
}) {
  const content = text && text.trim() ? text : fallback;
  const segments = splitHighlightSegments(content, keywords);

  return (
    <>
      {segments.map((seg, i) =>
        seg.highlight ? (
          <mark
            key={i}
            className="bg-amber-100 text-zinc-950 font-medium px-0.5 rounded-xs"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={i}>{seg.text}</span>
        )
      )}
    </>
  );
}
