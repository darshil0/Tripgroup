import type { Expense, Participant, Settlement } from '../types';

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

function roundCents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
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

    const uniqueSplitIds = Array.from(new Set(expense.splitWithIds)).filter(Boolean);
    if (uniqueSplitIds.length === 0) continue;

    // Distribute cents evenly so shares sum exactly to expense.amount
    const totalCents = Math.round(amount * 100);
    const baseCents = Math.floor(totalCents / uniqueSplitIds.length);
    let remainder = totalCents - baseCents * uniqueSplitIds.length;

    for (const uid of uniqueSplitIds) {
      const member = ensureMember(uid, 'Member');
      const shareCents = baseCents + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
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

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
