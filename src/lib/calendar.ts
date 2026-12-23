import { addDays, format, isValid, parseISO } from 'date-fns';
import type { ItineraryItem, Trip } from '../types';

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function toIcsDate(date: Date): string {
  return format(date, 'yyyyMMdd');
}

function toIcsDateTime(date: Date, time?: string | null): string | null {
  if (!time) return null;
  const match = time.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hh = match[1].padStart(2, '0');
  const mm = match[2].padStart(2, '0');
  return `${format(date, 'yyyyMMdd')}T${hh}${mm}00`;
}

export function buildTripIcs(trip: Trip, items: ItineraryItem[]): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Tripgroup//Group Holiday Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(trip.name)}`,
  ];

  const stamp = format(new Date(), "yyyyMMdd'T'HHmmss'Z'");
  const parsedStart = trip.startDate ? parseISO(trip.startDate) : null;
  const hasStart = parsedStart !== null && isValid(parsedStart);

  if (hasStart) {
    const parsedEnd = trip.endDate ? parseISO(trip.endDate) : null;
    const endInclusive =
      parsedEnd && isValid(parsedEnd) && parsedEnd >= parsedStart ? parsedEnd : parsedStart;
    const dtEndExclusive = addDays(endInclusive, 1);

    lines.push(
      'BEGIN:VEVENT',
      `UID:trip-${trip.id}@tripgroup`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${toIcsDate(parsedStart)}`,
      `DTEND;VALUE=DATE:${toIcsDate(dtEndExclusive)}`,
      `SUMMARY:${escapeIcsText(trip.name)}`,
      `LOCATION:${escapeIcsText(trip.destination)}`,
      `DESCRIPTION:${escapeIcsText(`Group trip to ${trip.destination}`)}`,
      'END:VEVENT'
    );

    for (const item of items) {
      const eventDate = addDays(parsedStart, Math.max(0, item.dayNumber - 1));
      const dtStartLocal = toIcsDateTime(eventDate, item.time);
      const description = [item.notes, item.costEstimate ? `Est. $${item.costEstimate} pp` : '']
        .filter(Boolean)
        .join('\n');

      lines.push('BEGIN:VEVENT', `UID:item-${item.id}@tripgroup`, `DTSTAMP:${stamp}`);
      if (dtStartLocal) {
        const startHour = Number(item.time!.split(':')[0]);
        const endHour = String((startHour + 1) % 24).padStart(2, '0');
        const endMin = item.time!.split(':')[1].padStart(2, '0');
        const endDate = startHour === 23 ? addDays(eventDate, 1) : eventDate;
        lines.push(`DTSTART:${dtStartLocal}`, `DTEND:${toIcsDate(endDate)}T${endHour}${endMin}00`);
      } else {
        lines.push(
          `DTSTART;VALUE=DATE:${toIcsDate(eventDate)}`,
          `DTEND;VALUE=DATE:${toIcsDate(addDays(eventDate, 1))}`
        );
      }
      lines.push(`SUMMARY:${escapeIcsText(`Day ${item.dayNumber}: ${item.title}`)}`);
      if (item.location) lines.push(`LOCATION:${escapeIcsText(item.location)}`);
      if (description) lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
      lines.push('END:VEVENT');
    }
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadTripIcs(trip: Trip, items: ItineraryItem[]): boolean {
  if (!trip.startDate || !isValid(parseISO(trip.startDate))) {
    return false;
  }
  const content = buildTripIcs(trip, items);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const safeName =
    trip.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'trip';
  anchor.href = url;
  anchor.download = `${safeName}.ics`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  return true;
}
