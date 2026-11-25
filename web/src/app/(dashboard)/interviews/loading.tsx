import { Skeleton } from "@/components/ui/Skeleton";

export default function InterviewsLoading() {
  return (
    <div className="w-full max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-3.5 w-96 max-w-full" />
        </div>
        <Skeleton className="h-8 w-32 rounded-lg" />
      </div>

      <section className="space-y-3">
        <Skeleton className="h-5 w-56" />
        <div className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-200">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
            >
              <div className="space-y-2">
                <Skeleton className="h-5 w-52" />
                <Skeleton className="h-3.5 w-72 max-w-full" />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Skeleton className="h-8 w-32 rounded-lg" />
                <Skeleton className="h-8 w-16 rounded-lg" />
                <Skeleton className="h-8 w-24 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
