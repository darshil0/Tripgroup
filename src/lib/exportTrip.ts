import { format, isValid, parseISO } from 'date-fns';
import {
  calculateCategoryTotals,
  calculateMemberBalances,
  calculateSuggestedSettlements,
  formatCurrency,
} from './expenses';
import type { TripSummaryResult } from '../services/geminiService';
import type {
  Booking,
  Expense,
  ItineraryItem,
  PackingItem,
  Participant,
  Poll,
  Settlement,
  Task,
  Trip,
  TripDocument,
} from '../types';

export interface TripExportBundle {
  trip: Trip;
  participants: Participant[];
  itinerary: ItineraryItem[];
  bookings: Booking[];
  packing: PackingItem[];
  polls: Poll[];
  expenses: Expense[];
  settlements: Settlement[];
  tasks: Task[];
  documents: TripDocument[];
  aiSummary?: TripSummaryResult | null;
}

function slugifyTripName(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'trip'
  );
}

function formatDateRange(startDate?: string | null, endDate?: string | null): string {
  if (!startDate) return 'Dates TBD';
  const start = parseISO(startDate);
  if (!isValid(start)) return 'Dates TBD';
  if (endDate) {
    const end = parseISO(endDate);
    if (isValid(end)) {
      return `${format(start, 'MMM d, yyyy')} - ${format(end, 'MMM d, yyyy')}`;
    }
  }
  return format(start, 'MMM d, yyyy');
}

function formatDateTimeShort(value?: string | null): string {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function sortedItinerary(items: ItineraryItem[]): ItineraryItem[] {
  return [...items].sort(
    (a, b) => a.dayNumber - b.dayNumber || (a.time || '99:99').localeCompare(b.time || '99:99')
  );
}

function sortedBookings(items: Booking[]): Booking[] {
  return [...items].sort((a, b) =>
    (a.startDateTime || '9999').localeCompare(b.startDateTime || '9999')
  );
}

/**
 * RFC-4180 cell escaper with spreadsheet formula-injection neutralization.
 */
function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = raw == null ? '' : String(raw);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Normalizes punctuation outside standard Latin-1 so built-in PDF fonts render cleanly.
 */
function pdfText(raw: string | number | null | undefined): string {
  if (raw == null) return '';
  const normalized = String(raw)
    .replace(/[–—]/g, '-')
    .replace(/→/g, '->')
    .replace(/[•·]/g, '|')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...');
  return Array.from(normalized)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code === 9 || code === 10 || code === 13 || (code >= 32 && code <= 255);
    })
    .join('');
}

/**
 * Builds a unified, spreadsheet-ready CSV containing trip details, summary metrics,
 * itinerary, bookings, expenses, balances, settlements, tasks, packing, polls, and docs.
 */
export function buildTripSummaryCsv(bundle: TripExportBundle): string {
  const {
    trip,
    participants,
    itinerary,
    bookings,
    packing,
    polls,
    expenses,
    settlements,
    tasks,
    documents,
    aiSummary,
  } = bundle;

  const balances = calculateMemberBalances(participants, expenses, settlements);
  const suggested = calculateSuggestedSettlements(balances);
  const categoryTotals = calculateCategoryTotals(expenses);
  const totalSpent = expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const travelerCount = participants.length || trip.participantCount;
  const groupBudget = trip.budget * Math.max(travelerCount, 1);
  const completedTasks = tasks.filter((t) => t.completed).length;
  const packedCount = packing.filter((p) => p.packed).length;
  const dateRange = formatDateRange(trip.startDate, trip.endDate);

  const rows: (string | number | null | undefined)[][] = [
    ['Section', 'Title / Name', 'Date / Day', 'Details', 'Amount (USD)', 'Status / Assigned'],
    ['Trip Summary', trip.name, dateRange, `Destination: ${trip.destination}`, '', trip.status],
    [
      'Trip Summary',
      'Travelers & Target Budget',
      '',
      `${travelerCount} of ${trip.groupSize} spots filled`,
      trip.budget.toFixed(2),
      'Budget per person',
    ],
    [
      'Trip Summary',
      'Total Logged Spend',
      '',
      `${expenses.length} expenses | Est. group budget ${groupBudget.toFixed(2)}`,
      totalSpent.toFixed(2),
      totalSpent <= groupBudget ? 'Within budget' : 'Over budget',
    ],
    [
      'Trip Summary',
      'Planning Progress',
      '',
      `${itinerary.length} itinerary stops | ${bookings.length} bookings | ${polls.length} polls`,
      '',
      `Tasks ${completedTasks}/${tasks.length} | Packing ${packedCount}/${packing.length}`,
    ],
  ];

  if (aiSummary) {
    rows.push([
      'AI Recap',
      aiSummary.headline,
      '',
      `${aiSummary.overview} ${aiSummary.budgetNote}`.trim(),
      '',
      'Generated snapshot',
    ]);
    for (const h of aiSummary.highlights) {
      rows.push(['AI Highlight', h, '', '', '', '']);
    }
    for (const r of aiSummary.reminders) {
      rows.push(['AI Reminder', r, '', '', '', '']);
    }
  }

  for (const b of balances) {
    const member = participants.find((p) => p.userId === b.userId);
    rows.push([
      'Traveler Balance',
      b.displayName,
      '',
      `Paid ${b.totalPaid.toFixed(2)} | Share ${b.totalShare.toFixed(2)}`,
      b.netBalance.toFixed(2),
      member?.role || 'member',
    ]);
  }

  for (const cat of categoryTotals) {
    rows.push([
      'Spend Category',
      cat.category,
      '',
      `${cat.count} entries (${cat.percentage.toFixed(1)}%)`,
      cat.total.toFixed(2),
      '',
    ]);
  }

  for (const item of sortedItinerary(itinerary)) {
    const detailParts = [item.category, item.location, item.notes].filter(Boolean);
    rows.push([
      'Itinerary',
      item.title,
      `Day ${item.dayNumber}${item.time ? ` ${item.time}` : ''}`,
      detailParts.join(' | '),
      item.costEstimate != null ? item.costEstimate.toFixed(2) : '',
      '',
    ]);
  }

  for (const bk of sortedBookings(bookings)) {
    const timeLabel = [formatDateTimeShort(bk.startDateTime), formatDateTimeShort(bk.endDateTime)]
      .filter(Boolean)
      .join(' to ');
    const details = [bk.type, bk.provider, bk.location, bk.notes].filter(Boolean).join(' | ');
    rows.push([
      'Booking',
      bk.title,
      timeLabel,
      details,
      bk.cost != null ? bk.cost.toFixed(2) : '',
      bk.confirmationCode ? `Conf: ${bk.confirmationCode}` : '',
    ]);
  }

  for (const e of expenses) {
    const details = [
      e.category,
      `Paid by ${e.paidByName}`,
      `Split: ${e.splitType || 'equal'} (${e.splitWithIds.length} travelers)`,
      e.notes,
    ]
      .filter(Boolean)
      .join(' | ');
    rows.push(['Expense', e.title, e.date || '', details, (Number(e.amount) || 0).toFixed(2), '']);
  }

  for (const s of settlements) {
    rows.push([
      'Settlement (Recorded)',
      `${s.fromUserName} -> ${s.toUserName}`,
      '',
      s.note || 'Marked settled',
      (Number(s.amount) || 0).toFixed(2),
      'Settled',
    ]);
  }

  for (const s of suggested) {
    rows.push([
      'Settlement (Suggested)',
      `${s.fromUserName} -> ${s.toUserName}`,
      '',
      'Remaining balance transfer',
      s.amount.toFixed(2),
      'Pending',
    ]);
  }

  for (const t of tasks) {
    rows.push([
      'Task',
      t.title,
      t.dueDate || '',
      [`Priority: ${t.priority}`, t.description].filter(Boolean).join(' | '),
      '',
      `${t.completed ? 'Done' : 'Open'}${t.assigneeName ? ` | ${t.assigneeName}` : ''}`,
    ]);
  }

  for (const item of packing) {
    rows.push([
      'Packing',
      item.name,
      '',
      `${item.category} | Qty ${item.quantity}`,
      '',
      `${item.packed ? 'Packed' : 'Unpacked'}${item.assignedToName ? ` | ${item.assignedToName}` : ''}`,
    ]);
  }

  for (const poll of polls) {
    const voteCounts = poll.options
      .map((opt) => {
        const count = Object.values(poll.votes || {}).filter((v) => v === opt.id).length;
        return `${opt.label}: ${count}`;
      })
      .join(' | ');
    rows.push([
      'Poll',
      poll.question,
      '',
      `${poll.type} | ${voteCounts}`,
      '',
      poll.closed ? 'Closed' : 'Open',
    ]);
  }

  for (const docItem of documents) {
    rows.push(['Document', docItem.name, '', docItem.url, '', docItem.type]);
  }

  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

export function downloadTripSummaryCsv(bundle: TripExportBundle): void {
  const csv = buildTripSummaryCsv(bundle);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slugifyTripName(bundle.trip.name)}-trip-summary.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Generates and downloads a print-ready editorial PDF dossier of the trip details and summary.
 * Dynamically imports jsPDF so it stays out of the initial client bundle.
 */
export async function downloadTripSummaryPdf(bundle: TripExportBundle): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const {
    trip,
    participants,
    itinerary,
    bookings,
    packing,
    polls,
    expenses,
    settlements,
    tasks,
    documents,
    aiSummary,
  } = bundle;

  const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'portrait' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 46;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 48;

  const BRAND: [number, number, number] = [255, 99, 33]; // #FF6321
  const INK: [number, number, number] = [18, 18, 20];
  const MUTED: [number, number, number] = [96, 98, 108];
  const RULE: [number, number, number] = [228, 228, 232];
  const SURFACE: [number, number, number] = [247, 247, 249];

  const balances = calculateMemberBalances(participants, expenses, settlements);
  const suggested = calculateSuggestedSettlements(balances);
  const categoryTotals = calculateCategoryTotals(expenses);
  const totalSpent = expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const travelerCount = participants.length || trip.participantCount;
  const groupBudget = trip.budget * Math.max(travelerCount, 1);
  const completedTasks = tasks.filter((t) => t.completed).length;
  const packedCount = packing.filter((p) => p.packed).length;
  const dateRange = formatDateRange(trip.startDate, trip.endDate);
  const generatedOn = format(new Date(), 'MMM d, yyyy');

  let y = 0;

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      doc.addPage();
      y = 50;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      doc.text(pdfText(`TRIPGROUP  |  ${trip.name}`), marginX, 28);
      doc.text(pdfText(trip.destination), pageWidth - marginX, 28, { align: 'right' });
      doc.setDrawColor(...RULE);
      doc.setLineWidth(0.75);
      doc.line(marginX, 34, pageWidth - marginX, 34);
    }
  };

  const drawSectionTitle = (title: string, meta?: string) => {
    ensureSpace(34);
    y += 10;
    doc.setFont('times', 'italic');
    doc.setFontSize(15);
    doc.setTextColor(...INK);
    doc.text(pdfText(title), marginX, y);
    if (meta) {
      doc.setFont('courier', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...MUTED);
      doc.text(pdfText(meta), pageWidth - marginX, y, { align: 'right' });
    }
    y += 6;
    doc.setDrawColor(...BRAND);
    doc.setLineWidth(1.1);
    doc.line(marginX, y, marginX + 28, y);
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.6);
    doc.line(marginX + 28, y, pageWidth - marginX, y);
    y += 14;
  };

  const drawWrapped = (
    text: string,
    x: number,
    maxWidth: number,
    fontSize: number,
    lineHeight: number,
    color: [number, number, number] = MUTED,
    font: 'helvetica' | 'times' | 'courier' = 'helvetica',
    style: 'normal' | 'bold' | 'italic' = 'normal'
  ) => {
    doc.setFont(font, style);
    doc.setFontSize(fontSize);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(pdfText(text), maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(lineHeight + 2);
      doc.text(line, x, y);
      y += lineHeight;
    }
  };

  // Editorial dark header band on page 1
  const bannerHeight = 132;
  doc.setFillColor(10, 10, 12);
  doc.rect(0, 0, pageWidth, bannerHeight, 'F');
  doc.setFillColor(...BRAND);
  doc.rect(0, 0, pageWidth, 4, 'F');

  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...BRAND);
  doc.text('TRIPGROUP  |  TRIP DETAILS & SUMMARY', marginX, 34);

  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(180, 180, 190);
  doc.text(pdfText(`Exported ${generatedOn}`), pageWidth - marginX, 34, { align: 'right' });

  doc.setFont('times', 'bolditalic');
  doc.setFontSize(26);
  doc.setTextColor(255, 255, 255);
  const titleLines = doc.splitTextToSize(pdfText(trip.name), contentWidth) as string[];
  doc.text(titleLines.slice(0, 2), marginX, 68);

  const metaY = titleLines.length > 1 ? 114 : 96;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(210, 210, 218);
  doc.text(
    pdfText(
      `${trip.destination}  |  ${dateRange}  |  ${travelerCount}/${trip.groupSize} travelers  |  ${trip.status.toUpperCase()}`
    ),
    marginX,
    metaY
  );

  y = bannerHeight + 24;

  // 4-column KPI summary strip
  const cardGap = 10;
  const cardWidth = (contentWidth - cardGap * 3) / 4;
  const cardHeight = 56;
  const kpis = [
    {
      label: 'TOTAL LOGGED',
      value: formatCurrency(totalSpent),
      sub: `${expenses.length} entries`,
    },
    {
      label: 'BUDGET TARGET',
      value: formatCurrency(trip.budget),
      sub: `per person (${formatCurrency(groupBudget)} grp)`,
    },
    {
      label: 'ITINERARY',
      value: `${bookings.length} / ${itinerary.length}`,
      sub: 'bookings / stops',
    },
    {
      label: 'READINESS',
      value: `${completedTasks}/${tasks.length} tasks`,
      sub: `${packedCount}/${packing.length} packed`,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * (cardWidth + cardGap);
    doc.setFillColor(...SURFACE);
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.6);
    doc.roundedRect(x, y, cardWidth, cardHeight, 4, 4, 'FD');

    doc.setFont('courier', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...MUTED);
    doc.text(kpi.label, x + 9, y + 15);

    doc.setFont('courier', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(...INK);
    doc.text(pdfText(kpi.value), x + 9, y + 32);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(pdfText(kpi.sub), x + 9, y + 45);
  });

  y += cardHeight + 18;

  // Optional AI Recap summary callout
  if (aiSummary) {
    drawSectionTitle('AI trip recap', 'Snapshot');
    drawWrapped(aiSummary.headline, marginX, contentWidth, 11, 15, INK, 'helvetica', 'bold');
    y += 2;
    drawWrapped(aiSummary.overview, marginX, contentWidth, 9.5, 13.5, MUTED);

    if (aiSummary.highlights.length > 0) {
      y += 4;
      doc.setFont('courier', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(16, 120, 80);
      doc.text('HIGHLIGHTS', marginX, y);
      y += 11;
      for (const h of aiSummary.highlights) {
        drawWrapped(`- ${h}`, marginX + 6, contentWidth - 6, 9, 12.5, INK);
      }
    }

    if (aiSummary.reminders.length > 0) {
      y += 4;
      doc.setFont('courier', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...BRAND);
      doc.text('BEFORE YOU GO', marginX, y);
      y += 11;
      for (const r of aiSummary.reminders) {
        drawWrapped(`- ${r}`, marginX + 6, contentWidth - 6, 9, 12.5, INK);
      }
    }

    if (aiSummary.budgetNote) {
      y += 3;
      drawWrapped(aiSummary.budgetNote, marginX, contentWidth, 8.5, 12, MUTED, 'courier', 'normal');
    }
    y += 6;
  }

  // Travelers & Balances
  if (balances.length > 0) {
    drawSectionTitle('Travelers & balances', `${balances.length} members`);
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text('TRAVELER', marginX, y);
    doc.text('PAID', marginX + 250, y, { align: 'right' });
    doc.text('SHARE', marginX + 350, y, { align: 'right' });
    doc.text('NET BALANCE', pageWidth - marginX, y, { align: 'right' });
    y += 6;
    doc.setDrawColor(...RULE);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 12;

    for (const b of balances) {
      ensureSpace(16);
      const member = participants.find((p) => p.userId === b.userId);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...INK);
      doc.text(
        pdfText(`${b.displayName}${member?.role === 'admin' ? ' (Admin)' : ''}`),
        marginX,
        y
      );
      doc.setFont('courier', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...MUTED);
      doc.text(formatCurrency(b.totalPaid), marginX + 250, y, { align: 'right' });
      doc.text(formatCurrency(b.totalShare), marginX + 350, y, { align: 'right' });
      if (b.netBalance > 0.01) doc.setTextColor(16, 120, 80);
      else if (b.netBalance < -0.01) doc.setTextColor(180, 90, 20);
      else doc.setTextColor(...MUTED);
      doc.text(
        `${b.netBalance > 0.01 ? '+' : ''}${formatCurrency(b.netBalance)}`,
        pageWidth - marginX,
        y,
        {
          align: 'right',
        }
      );
      y += 15;
    }
    y += 4;
  }

  // Category spend bars
  if (categoryTotals.length > 0) {
    drawSectionTitle('Spend by category', formatCurrency(totalSpent));
    const barMaxW = contentWidth - 220;
    for (const cat of categoryTotals) {
      ensureSpace(18);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...INK);
      doc.text(pdfText(cat.category.charAt(0).toUpperCase() + cat.category.slice(1)), marginX, y);

      doc.setFillColor(...SURFACE);
      doc.rect(marginX + 95, y - 7, barMaxW, 8, 'F');
      doc.setFillColor(...BRAND);
      doc.rect(marginX + 95, y - 7, Math.max(3, (cat.percentage / 100) * barMaxW), 8, 'F');

      doc.setFont('courier', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...MUTED);
      doc.text(
        pdfText(`${formatCurrency(cat.total)} (${Math.round(cat.percentage)}%)`),
        pageWidth - marginX,
        y,
        { align: 'right' }
      );
      y += 17;
    }
    y += 4;
  }

  // Itinerary
  if (itinerary.length > 0) {
    drawSectionTitle('Day-by-day itinerary', `${itinerary.length} stops`);
    const ordered = sortedItinerary(itinerary);
    let currentDay = -1;
    for (const item of ordered) {
      ensureSpace(28);
      if (item.dayNumber !== currentDay) {
        currentDay = item.dayNumber;
        if (y > 60) y += 3;
        doc.setFont('courier', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...BRAND);
        doc.text(`DAY ${currentDay}`, marginX, y);
        y += 13;
      }

      doc.setFont('courier', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...MUTED);
      doc.text(pdfText(item.time || '--:--'), marginX, y);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...INK);
      doc.text(pdfText(item.title), marginX + 46, y);

      if (item.costEstimate != null && item.costEstimate > 0) {
        doc.setFont('courier', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...MUTED);
        doc.text(formatCurrency(item.costEstimate), pageWidth - marginX, y, { align: 'right' });
      }
      y += 12;

      const sub = [item.category, item.location, item.notes].filter(Boolean).join(' | ');
      if (sub) {
        drawWrapped(sub, marginX + 46, contentWidth - 46, 8.2, 11, MUTED);
      }
      y += 4;
    }
  }

  // Bookings & confirmations
  if (bookings.length > 0) {
    drawSectionTitle('Bookings & confirmations', `${bookings.length} reservations`);
    for (const bk of sortedBookings(bookings)) {
      ensureSpace(34);
      doc.setFont('courier', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...BRAND);
      doc.text(
        pdfText(`${bk.type.toUpperCase()}${bk.provider ? ` | ${bk.provider}` : ''}`),
        marginX,
        y
      );
      if (bk.confirmationCode) {
        doc.setTextColor(...INK);
        doc.text(pdfText(`CONF: ${bk.confirmationCode}`), pageWidth - marginX, y, {
          align: 'right',
        });
      }
      y += 12;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...INK);
      doc.text(pdfText(bk.title), marginX, y);
      if (bk.cost != null && bk.cost > 0) {
        doc.setFont('courier', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(...MUTED);
        doc.text(formatCurrency(bk.cost), pageWidth - marginX, y, { align: 'right' });
      }
      y += 12;

      const meta = [
        [formatDateTimeShort(bk.startDateTime), formatDateTimeShort(bk.endDateTime)]
          .filter(Boolean)
          .join(' -> '),
        bk.location,
        bk.notes,
      ]
        .filter(Boolean)
        .join(' | ');
      if (meta) {
        drawWrapped(meta, marginX, contentWidth, 8.3, 11, MUTED);
      }
      y += 5;
    }
  }

  // Expenses & Settlements
  if (expenses.length > 0 || suggested.length > 0 || settlements.length > 0) {
    drawSectionTitle('Expenses & settlements', `${expenses.length} logged`);
    for (const e of expenses) {
      ensureSpace(22);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.2);
      doc.setTextColor(...INK);
      doc.text(pdfText(e.title), marginX, y);

      doc.setFont('courier', 'normal');
      doc.setFontSize(9);
      doc.text(formatCurrency(e.amount), pageWidth - marginX, y, { align: 'right' });
      y += 11;

      const meta = `${e.date || 'No date'} | Paid by ${e.paidByName} | ${e.category} | ${e.splitType || 'equal'} split (${e.splitWithIds.length})`;
      drawWrapped(meta, marginX, contentWidth, 7.8, 10, MUTED);
      y += 4;
    }

    if (suggested.length > 0) {
      y += 4;
      ensureSpace(24);
      doc.setFont('courier', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...BRAND);
      doc.text('SUGGESTED SETTLEMENTS', marginX, y);
      y += 12;
      for (const s of suggested) {
        ensureSpace(14);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.8);
        doc.setTextColor(...INK);
        doc.text(pdfText(`${s.fromUserName} -> ${s.toUserName}`), marginX, y);
        doc.setFont('courier', 'normal');
        doc.text(formatCurrency(s.amount), pageWidth - marginX, y, { align: 'right' });
        y += 13;
      }
    }

    if (settlements.length > 0) {
      y += 4;
      ensureSpace(24);
      doc.setFont('courier', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(16, 120, 80);
      doc.text('RECORDED SETTLEMENTS', marginX, y);
      y += 12;
      for (const s of settlements) {
        ensureSpace(14);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.8);
        doc.setTextColor(...MUTED);
        doc.text(pdfText(`${s.fromUserName} paid ${s.toUserName}`), marginX, y);
        doc.setFont('courier', 'normal');
        doc.text(formatCurrency(s.amount), pageWidth - marginX, y, { align: 'right' });
        y += 13;
      }
    }
  }

  // Tasks
  if (tasks.length > 0) {
    drawSectionTitle('Shared tasks', `${completedTasks}/${tasks.length} done`);
    for (const t of tasks) {
      ensureSpace(15);
      const box = t.completed ? '[x]' : '[ ]';
      const meta = [t.priority.toUpperCase(), t.assigneeName, t.dueDate]
        .filter(Boolean)
        .join(' | ');
      doc.setFont('courier', 'normal');
      doc.setFontSize(8.3);
      doc.setTextColor(t.completed ? 140 : 18, t.completed ? 140 : 18, t.completed ? 146 : 20);
      doc.text(box, marginX, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(pdfText(t.title), marginX + 24, y);
      if (meta) {
        doc.setFont('courier', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...MUTED);
        doc.text(pdfText(meta), pageWidth - marginX, y, { align: 'right' });
      }
      y += 14;
    }
  }

  // Packing checklist
  if (packing.length > 0) {
    drawSectionTitle('Packing list', `${packedCount}/${packing.length} packed`);
    for (const p of packing) {
      ensureSpace(14);
      const box = p.packed ? '[x]' : '[ ]';
      const right = [p.category, p.assignedToName].filter(Boolean).join(' | ');
      doc.setFont('courier', 'normal');
      doc.setFontSize(8.3);
      doc.setTextColor(p.packed ? 140 : 18, p.packed ? 140 : 18, p.packed ? 146 : 20);
      doc.text(box, marginX, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(pdfText(`${p.name}${p.quantity > 1 ? ` (x${p.quantity})` : ''}`), marginX + 24, y);
      if (right) {
        doc.setFont('courier', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...MUTED);
        doc.text(pdfText(right), pageWidth - marginX, y, { align: 'right' });
      }
      y += 13.5;
    }
  }

  // Polls & Document links
  if (polls.length > 0 || documents.length > 0) {
    drawSectionTitle('Polls & saved links', `${polls.length} polls | ${documents.length} docs`);
    for (const poll of polls) {
      const results = poll.options
        .map((opt) => {
          const count = Object.values(poll.votes || {}).filter((v) => v === opt.id).length;
          return `${opt.label} (${count})`;
        })
        .join(', ');
      drawWrapped(
        `${poll.closed ? '[Closed]' : '[Open]'} ${poll.question}`,
        marginX,
        contentWidth,
        9.2,
        12,
        INK,
        'helvetica',
        'bold'
      );
      drawWrapped(results, marginX + 8, contentWidth - 8, 8.2, 11, MUTED);
      y += 3;
    }

    for (const docItem of documents) {
      ensureSpace(22);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(...INK);
      doc.text(pdfText(`${docItem.name} (${docItem.type})`), marginX, y);
      y += 10;
      drawWrapped(docItem.url, marginX, contentWidth, 7.6, 10, MUTED, 'courier', 'normal');
      y += 3;
    }
  }

  // Footer with page numbers on every page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.6);
    doc.line(marginX, pageHeight - 32, pageWidth - marginX, pageHeight - 32);
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(pdfText(`Generated by Tripgroup on ${generatedOn}`), marginX, pageHeight - 20);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginX, pageHeight - 20, {
      align: 'right',
    });
  }

  doc.save(`${slugifyTripName(trip.name)}-trip-summary.pdf`);
}
