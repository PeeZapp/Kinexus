export type CalendarOpenRequest = {
  day?: string;
  /** With mode 'edit' opens the edit sheet; with 'detail' opens the read-only detail sheet. */
  eventId?: string;
  mode?: 'day' | 'edit' | 'detail';
};

let pending: CalendarOpenRequest | null = null;

export function queueCalendarOpen(request: CalendarOpenRequest): void {
  pending = request;
}

export function takeCalendarOpen(): CalendarOpenRequest | null {
  const next = pending;
  pending = null;
  return next;
}

export function peekCalendarOpen(): CalendarOpenRequest | null {
  return pending;
}
