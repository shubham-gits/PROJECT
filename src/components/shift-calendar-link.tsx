import { CalendarPlus } from "lucide-react";

export function ShiftCalendarLink({ shiftId }: { shiftId: string }) {
  return (
    <a href={`/api/shifts/${shiftId}/calendar`} download className="action-secondary gap-2">
      <CalendarPlus aria-hidden="true" className="size-4 shrink-0" />
      Add to calendar
    </a>
  );
}
