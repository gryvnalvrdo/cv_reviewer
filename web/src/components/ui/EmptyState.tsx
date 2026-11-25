import { cn } from "@/lib/cn";

export function EmptyState({
  icon,
  title,
  description,
  actions,
  className,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-dashed border-zinc-300 bg-white p-8 text-center flex flex-col items-center justify-center",
        className
      )}
    >
      <div className="h-10 w-10 rounded-lg bg-zinc-100 border border-zinc-200 text-zinc-600 flex items-center justify-center mb-3">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-zinc-900">{title}</h3>
      <p className="text-xs text-zinc-500 mt-1 max-w-md leading-relaxed">
        {description}
      </p>
      {actions ? (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
