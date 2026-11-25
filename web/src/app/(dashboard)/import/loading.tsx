import { Skeleton } from "@/components/ui/Skeleton";

export default function ImportLoading() {
  return (
    <div className="w-full max-w-5xl mx-auto space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-3.5 w-96 max-w-full" />
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Skeleton className="h-8 w-52 rounded-lg" />
          <Skeleton className="h-8 w-28 rounded-lg" />
        </div>
      </div>

      <div className="border-b border-zinc-200 pb-2.5 flex flex-wrap gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-6 w-28" />
        ))}
      </div>

      <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Skeleton className="h-4 w-72 max-w-full" />
          <Skeleton className="h-8 w-52 rounded-lg" />
        </div>
        <div className="h-48 rounded-xl border-2 border-dashed border-zinc-200 flex flex-col items-center justify-center gap-3 p-6">
          <Skeleton className="h-10 w-10 rounded-full" />
          <Skeleton className="h-4 w-64 max-w-full" />
          <Skeleton className="h-3 w-48 max-w-full" />
        </div>
      </div>
    </div>
  );
}
