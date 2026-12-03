import type { ShiftState } from "@/server/shifts";

export type ShiftDisplayState = ShiftState | "past";

export const shiftLabels = {
  open: "Open", partial: "Partially Filled", filled: "Filled", past: "Past", closed: "Closed",
} satisfies Record<ShiftDisplayState, string>;

export function displayShiftState(shift: { state: ShiftState; ends_at: Date }, reference: Date): ShiftDisplayState {
  return shift.state !== "closed" && shift.ends_at <= reference ? "past" : shift.state;
}
