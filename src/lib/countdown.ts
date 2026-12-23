import { differenceInCalendarDays, isValid, parseISO } from 'date-fns';

export interface TripCountdown {
  label: string;
  detail: string;
  phase: 'unscheduled' | 'upcoming' | 'today' | 'ongoing' | 'past';
  durationDays: number | null;
}

export function getTripCountdown(
  startDate?: string | null,
  endDate?: string | null,
  now: Date = new Date()
): TripCountdown {
  if (!startDate) {
    return {
      label: 'Dates TBD',
      detail: 'Set dates in Trip Settings',
      phase: 'unscheduled',
      durationDays: null,
    };
  }

  const start = parseISO(startDate);
  if (!isValid(start)) {
    return {
      label: 'Dates TBD',
      detail: 'Invalid start date',
      phase: 'unscheduled',
      durationDays: null,
    };
  }

  const end = endDate ? parseISO(endDate) : null;
  const hasValidEnd = end !== null && isValid(end) && end >= start;
  const durationDays = hasValidEnd ? differenceInCalendarDays(end, start) + 1 : null;

  const daysUntil = differenceInCalendarDays(start, now);

  if (daysUntil > 1) {
    return {
      label: `${daysUntil} days to go`,
      detail: durationDays ? `${durationDays}-day trip` : 'Countdown active',
      phase: 'upcoming',
      durationDays,
    };
  }

  if (daysUntil === 1) {
    return {
      label: 'Departs tomorrow',
      detail: durationDays ? `${durationDays}-day trip` : 'Final prep',
      phase: 'upcoming',
      durationDays,
    };
  }

  if (daysUntil === 0) {
    return {
      label: 'Departs today',
      detail: durationDays ? `Day 1 of ${durationDays}` : 'Have a great trip',
      phase: 'today',
      durationDays,
    };
  }

  if (hasValidEnd && differenceInCalendarDays(end, now) >= 0) {
    const dayNum = Math.abs(daysUntil) + 1;
    return {
      label: `Day ${dayNum} in progress`,
      detail: durationDays ? `of ${durationDays} days` : 'Currently traveling',
      phase: 'ongoing',
      durationDays,
    };
  }

  const daysAgo = Math.abs(hasValidEnd ? differenceInCalendarDays(end, now) : daysUntil);
  return {
    label: daysAgo === 1 ? 'Ended yesterday' : `Ended ${daysAgo} days ago`,
    detail: durationDays ? `${durationDays}-day trip` : 'Completed trip',
    phase: 'past',
    durationDays,
  };
}
