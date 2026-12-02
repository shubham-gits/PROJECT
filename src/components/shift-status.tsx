import { shiftLabels } from "@/lib/shift-state";
import { cn } from "@/lib/utils";
import type { ShiftState } from "@/server/shifts";

const statusColors = {
  open: "border-emerald-200 bg-emerald-50 text-emerald-900",
  partial: "border-amber-200 bg-amber-50 text-amber-900",
  filled: "border-blue-200 bg-blue-50 text-blue-900",
  closed: "border-slate-200 bg-slate-100 text-slate-700",
} satisfies Record<ShiftState, string>;

export function ShiftStatus({ state }: { state: ShiftState }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold", statusColors[state])}>
      {shiftLabels[state]}
    </span>
  );
}
