import { Skeleton } from "@/components/ui/Skeleton";

export default function ApplyLoading() {
  return (
    <main className="min-h-screen bg-zinc-50 py-10 px-4">
      <div className="max-w-xl mx-auto rounded-xl border border-zinc-200 bg-white p-6 space-y-5">
        <div className="space-y-2 border-b border-zinc-200 pb-4">
          <Skeleton className="h-5 w-28 rounded-full" />
          <Skeleton className="h-7 w-64 max-w-full" />
          <Skeleton className="h-3.5 w-48" />
        </div>

        <div className="space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="space-y-1.5">
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="h-9 w-full rounded-lg" />
            </div>
          ))}
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      </div>
    </main>
  );
}
