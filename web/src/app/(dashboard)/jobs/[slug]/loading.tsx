import { Skeleton } from "@/components/ui/Skeleton";

export default function JobScreeningLoading() {
  return (
    <div className="w-full space-y-3.5 pb-24 lg:pb-8">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-2 min-w-0">
          <Skeleton className="h-3.5 w-40" />
          <div className="flex flex-wrap items-center gap-3">
            <Skeleton className="h-7 w-52" />
            <Skeleton className="h-4 w-44" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Skeleton className="h-8 w-56 rounded-lg" />
          <Skeleton className="h-8 w-24 rounded-lg" />
          <Skeleton className="h-8 w-20 rounded-lg" />
        </div>
      </div>

      <section className="rounded-xl border border-zinc-200 bg-white">
        <div className="px-4 py-3 border-b border-zinc-200 flex flex-wrap items-center gap-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-6 w-20 rounded-md" />
          ))}
        </div>
        <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-24 rounded-lg" />
            <Skeleton className="h-8 w-36 rounded-lg" />
          </div>
          <Skeleton className="h-8 w-full sm:w-72 rounded-lg" />
        </div>
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-200">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="px-4 py-3.5 flex items-start sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="flex items-center gap-2 pt-0.5 shrink-0">
                <Skeleton className="h-4 w-4 rounded" />
                <Skeleton className="h-4 w-7" />
                <Skeleton className="h-4 w-4 rounded-full" />
              </div>
              <div className="space-y-2 min-w-0 flex-1">
                <Skeleton className="h-4 w-48 max-w-full" />
                <Skeleton className="h-3.5 w-80 max-w-full" />
                <div className="flex flex-wrap items-center gap-1.5">
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                  <Skeleton className="h-5 w-24 rounded-full" />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Skeleton className="h-7 w-14 rounded-full" />
              <Skeleton className="h-8 w-8 rounded-lg" />
              <Skeleton className="h-8 w-8 rounded-lg" />
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
