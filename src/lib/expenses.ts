import type { Expense, ExpenseCategory, Participant, Settlement } from '../types';

export interface MemberBalance {
  userId: string;
  displayName: string;
  totalPaid: number;
  totalShare: number;
  settlementsSent: number;
  settlementsReceived: number;
  netBalance: number; // positive = owed money, negative = owes money
}

export interface SuggestedSettlement {
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  amount: number;
}

export interface CategoryTotal {
  category: ExpenseCategory;
  total: number;
  percentage: number;
  count: number;
}

function roundCents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function allocateEqualCents(totalCents: number, memberIds: string[]): Map<string, number> {
  const shares = new Map<string, number>();
  if (memberIds.length === 0) return shares;
  const baseCents = Math.floor(totalCents / memberIds.length);
  let remainder = totalCents - baseCents * memberIds.length;
  for (const uid of memberIds) {
    shares.set(uid, baseCents + (remainder > 0 ? 1 : 0));
    if (remainder > 0) remainder--;
  }
  return shares;
}

/**
 * Resolves per-member share in integer cents for equal, exact, or percentage splits.
 * Falls back cleanly to equal splitting if custom split metadata is absent or empty.
 */
export function resolveExpenseSharesCents(
  expense: Pick<Expense, 'amount' | 'splitWithIds' | 'splitType' | 'splitValues'>
): Map<string, number> {
  const amount = Number(expense.amount) || 0;
  const totalCents = Math.round(amount * 100);
  const uniqueSplitIds = Array.from(new Set(expense.splitWithIds)).filter(Boolean);
  if (totalCents <= 0 || uniqueSplitIds.length === 0) {
    return new Map();
  }

  const splitType = expense.splitType || 'equal';
  const splitValues = expense.splitValues;

  if (splitType === 'exact' && splitValues && typeof splitValues === 'object') {
    const shares = new Map<string, number>();
    let anyPositive = false;
    for (const uid of uniqueSplitIds) {
      const val = Number(splitValues[uid]);
      const cents = Number.isFinite(val) && val > 0 ? Math.round(val * 100) : 0;
      if (cents > 0) anyPositive = true;
      shares.set(uid, cents);
    }
    if (anyPositive) return shares;
  }

  if (splitType === 'percentage' && splitValues && typeof splitValues === 'object') {
    const pctEntries = uniqueSplitIds.map((uid) => {
      const rawPct = Number(splitValues[uid]);
      const pct = Number.isFinite(rawPct) && rawPct > 0 ? rawPct : 0;
      return { uid, pct };
    });
    const totalPct = pctEntries.reduce((sum, entry) => sum + entry.pct, 0);
    if (totalPct > 0) {
      // Largest-remainder rounding so percentage shares always sum exactly to totalCents
      const scaled = pctEntries.map((entry) => {
        const exactCents = (entry.pct / totalPct) * totalCents;
        const floored = Math.floor(exactCents);
        return { uid: entry.uid, floored, frac: exactCents - floored };
      });
      let remainder = totalCents - scaled.reduce((sum, s) => sum + s.floored, 0);
      const order = [...scaled].sort((a, b) => b.frac - a.frac);
      const extra = new Map<string, number>();
      for (let i = 0; i < order.length && remainder > 0; i++) {
        extra.set(order[i].uid, 1);
        remainder--;
      }
      const shares = new Map<string, number>();
      for (const s of scaled) {
        shares.set(s.uid, s.floored + (extra.get(s.uid) ?? 0));
      }
      return shares;
    }
  }

  return allocateEqualCents(totalCents, uniqueSplitIds);
}

/**
 * Computes per-member totals and net balance across expenses and recorded settlements.
 */
export function calculateMemberBalances(
  participants: Participant[],
  expenses: Expense[],
  settlements: Settlement[]
): MemberBalance[] {
  const map = new Map<string, MemberBalance>();

  for (const p of participants) {
    map.set(p.userId, {
      userId: p.userId,
      displayName: p.displayName || 'Traveler',
      totalPaid: 0,
      totalShare: 0,
      settlementsSent: 0,
      settlementsReceived: 0,
      netBalance: 0,
    });
  }

  const ensureMember = (userId: string, displayName: string): MemberBalance => {
    const existing = map.get(userId);
    if (existing) return existing;
    const created: MemberBalance = {
      userId,
      displayName: displayName || 'Traveler',
      totalPaid: 0,
      totalShare: 0,
      settlementsSent: 0,
      settlementsReceived: 0,
      netBalance: 0,
    };
    map.set(userId, created);
    return created;
  };

  for (const expense of expenses) {
    const amount = Number(expense.amount) || 0;
    if (amount <= 0) continue;

    const payer = ensureMember(expense.paidById, expense.paidByName);
    payer.totalPaid = roundCents(payer.totalPaid + amount);

    const shares = resolveExpenseSharesCents(expense);
    for (const [uid, shareCents] of shares.entries()) {
      const member = ensureMember(uid, 'Member');
      member.totalShare = roundCents(member.totalShare + shareCents / 100);
    }
  }

  for (const s of settlements) {
    const amount = Number(s.amount) || 0;
    if (amount <= 0 || s.fromUserId === s.toUserId) continue;
    const from = ensureMember(s.fromUserId, s.fromUserName);
    const to = ensureMember(s.toUserId, s.toUserName);
    from.settlementsSent = roundCents(from.settlementsSent + amount);
    to.settlementsReceived = roundCents(to.settlementsReceived + amount);
  }

  return Array.from(map.values()).map((entry) => ({
    ...entry,
    netBalance: roundCents(
      entry.totalPaid - entry.totalShare + entry.settlementsSent - entry.settlementsReceived
    ),
  }));
}

/**
 * Aggregates logged expense totals by category, sorted from largest to smallest.
 */
export function calculateCategoryTotals(expenses: Expense[]): CategoryTotal[] {
  const buckets = new Map<ExpenseCategory, { total: number; count: number }>();
  let grandTotal = 0;

  for (const expense of expenses) {
    const amount = Number(expense.amount) || 0;
    if (amount <= 0) continue;
    grandTotal = roundCents(grandTotal + amount);
    const existing = buckets.get(expense.category) ?? { total: 0, count: 0 };
    buckets.set(expense.category, {
      total: roundCents(existing.total + amount),
      count: existing.count + 1,
    });
  }

  if (grandTotal <= 0) return [];

  return Array.from(buckets.entries())
    .map(([category, data]) => ({
      category,
      total: data.total,
      percentage: roundCents((data.total / grandTotal) * 100),
      count: data.count,
    }))
    .sort((a, b) => b.total - a.total);
}

/**
 * Generates a compact list of suggested transfers to settle all outstanding balances.
 */
export function calculateSuggestedSettlements(balances: MemberBalance[]): SuggestedSettlement[] {
  const debtors = balances
    .filter((b) => b.netBalance < -0.01)
    .map((b) => ({ userId: b.userId, displayName: b.displayName, amount: -b.netBalance }))
    .sort((a, b) => b.amount - a.amount);

  const creditors = balances
    .filter((b) => b.netBalance > 0.01)
    .map((b) => ({ userId: b.userId, displayName: b.displayName, amount: b.netBalance }))
    .sort((a, b) => b.amount - a.amount);

  const transfers: SuggestedSettlement[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const transfer = roundCents(Math.min(debtor.amount, creditor.amount));

    if (transfer > 0.01) {
      transfers.push({
        fromUserId: debtor.userId,
        fromUserName: debtor.displayName,
        toUserId: creditor.userId,
        toUserName: creditor.displayName,
        amount: transfer,
      });
    }

    debtor.amount = roundCents(debtor.amount - transfer);
    creditor.amount = roundCents(creditor.amount - transfer);

    if (debtor.amount <= 0.01) i++;
    if (creditor.amount <= 0.01) j++;
  }

  return transfers;
}

/**
 * RFC-4180 CSV cell escaper with spreadsheet formula-injection neutralization.
 */
function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = raw == null ? '' : String(raw);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildExpensesCsv(expenses: Expense[], participants: Participant[]): string {
  const nameById = new Map(participants.map((p) => [p.userId, p.displayName || 'Traveler']));
  const headers = [
    'Date',
    'Title',
    'Category',
    'Amount (USD)',
    'Paid By',
    'Split Type',
    'Split Between',
    'Shares (USD)',
    'Notes',
  ];

  const rows = expenses.map((expense) => {
    const splitType = expense.splitType || 'equal';
    const shares = resolveExpenseSharesCents(expense);
    const memberNames = expense.splitWithIds.map((uid) => nameById.get(uid) || 'Member').join('; ');
    const shareSummary = Array.from(shares.entries())
      .map(([uid, cents]) => `${nameById.get(uid) || 'Member'}: ${(cents / 100).toFixed(2)}`)
      .join('; ');

    return [
      expense.date || '',
      expense.title,
      expense.category,
      (Number(expense.amount) || 0).toFixed(2),
      expense.paidByName || nameById.get(expense.paidById) || 'Member',
      splitType,
      memberNames,
      shareSummary,
      expense.notes || '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function downloadExpensesCsv(
  tripName: string,
  expenses: Expense[],
  participants: Participant[]
): void {
  const csv = buildExpensesCsv(expenses, participants);
  const slug =
    tripName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'trip';
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slug}-expenses.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
