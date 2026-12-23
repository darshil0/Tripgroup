import React, { useMemo, useState } from 'react';
import { format, isValid, parseISO } from 'date-fns';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  Trash2,
} from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { useAuth } from '../AuthContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  calculateCategoryTotals,
  calculateMemberBalances,
  calculateSuggestedSettlements,
  downloadExpensesCsv,
  formatCurrency,
  type SuggestedSettlement,
} from '../../lib/expenses';
import type {
  Expense,
  ExpenseCategory,
  ExpenseSplitType,
  Participant,
  Settlement,
  Trip,
} from '../../types';
import { Modal } from '../Modal';
import type { ToastType } from '../Toast';
import { cn } from '../../lib/utils';

const CATEGORIES: { value: ExpenseCategory; label: string; color: string }[] = [
  { value: 'lodging', label: 'Lodging', color: '#FF6321' },
  { value: 'transport', label: 'Transport', color: '#60A5FA' },
  { value: 'food', label: 'Food & Drink', color: '#34D399' },
  { value: 'activity', label: 'Activity', color: '#FBBF24' },
  { value: 'other', label: 'Other', color: '#A1A1AA' },
];

const CATEGORY_META = Object.fromEntries(CATEGORIES.map((c) => [c.value, c])) as Record<
  ExpenseCategory,
  { value: ExpenseCategory; label: string; color: string }
>;

const SPLIT_TYPES: { value: ExpenseSplitType; label: string }[] = [
  { value: 'equal', label: 'Equal' },
  { value: 'exact', label: 'Exact $' },
  { value: 'percentage', label: 'Percent %' },
];

export function ExpensesTab({
  trip,
  participants,
  expenses,
  settlements,
  onNotify,
}: {
  trip: Trip;
  participants: Participant[];
  expenses: Expense[];
  settlements: Settlement[];
  onNotify: (message: string, type?: ToastType) => void;
}) {
  const { user } = useAuth();
  const [isExpenseOpen, setIsExpenseOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [saving, setSaving] = useState(false);

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const [form, setForm] = useState({
    title: '',
    amount: '',
    category: 'food' as ExpenseCategory,
    paidById: user?.uid || '',
    splitWithIds: participants.map((p) => p.userId),
    splitType: 'equal' as ExpenseSplitType,
    splitInputs: {} as Record<string, string>,
    date: todayStr,
    notes: '',
  });

  const balances = useMemo(
    () => calculateMemberBalances(participants, expenses, settlements),
    [participants, expenses, settlements]
  );

  const suggested = useMemo(() => calculateSuggestedSettlements(balances), [balances]);
  const categoryTotals = useMemo(() => calculateCategoryTotals(expenses), [expenses]);

  const totalSpent = useMemo(
    () => expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    [expenses]
  );

  const buildEvenSplitInputs = (
    splitType: ExpenseSplitType,
    memberIds: string[],
    amountStr: string
  ): Record<string, string> => {
    const next: Record<string, string> = {};
    if (memberIds.length === 0) return next;
    if (splitType === 'percentage') {
      const base = Math.floor((100 / memberIds.length) * 100) / 100;
      let rem = Math.round((100 - base * memberIds.length) * 100);
      for (const uid of memberIds) {
        const extra = rem > 0 ? 0.01 : 0;
        if (rem > 0) rem--;
        next[uid] = (base + extra).toFixed(2).replace(/\.00$/, '');
      }
      return next;
    }
    if (splitType === 'exact') {
      const amount = Number(amountStr) || 0;
      const totalCents = Math.round(amount * 100);
      const baseCents = Math.floor(totalCents / memberIds.length);
      let rem = totalCents - baseCents * memberIds.length;
      for (const uid of memberIds) {
        const cents = baseCents + (rem > 0 ? 1 : 0);
        if (rem > 0) rem--;
        next[uid] = amount > 0 ? (cents / 100).toFixed(2) : '';
      }
    }
    return next;
  };

  const openCreate = () => {
    setEditing(null);
    const defaultSplitIds =
      participants.length > 0 ? participants.map((p) => p.userId) : user ? [user.uid] : [];
    setForm({
      title: '',
      amount: '',
      category: 'food',
      paidById: user?.uid || participants[0]?.userId || '',
      splitWithIds: defaultSplitIds,
      splitType: 'equal',
      splitInputs: {},
      date: todayStr,
      notes: '',
    });
    setIsExpenseOpen(true);
  };

  const openEdit = (expense: Expense) => {
    setEditing(expense);
    const splitType = expense.splitType || 'equal';
    const splitInputs: Record<string, string> = {};
    if (expense.splitValues && typeof expense.splitValues === 'object') {
      for (const [uid, value] of Object.entries(expense.splitValues)) {
        splitInputs[uid] = String(value);
      }
    }
    setForm({
      title: expense.title,
      amount: String(expense.amount),
      category: expense.category,
      paidById: expense.paidById,
      splitWithIds: expense.splitWithIds,
      splitType,
      splitInputs,
      date: expense.date,
      notes: expense.notes || '',
    });
    setIsExpenseOpen(true);
  };

  const toggleSplitMember = (uid: string) => {
    setForm((prev) => {
      const exists = prev.splitWithIds.includes(uid);
      if (exists && prev.splitWithIds.length === 1) return prev;
      const nextIds = exists
        ? prev.splitWithIds.filter((id) => id !== uid)
        : [...prev.splitWithIds, uid];
      const nextInputs = { ...prev.splitInputs };
      if (exists) {
        delete nextInputs[uid];
      } else if (prev.splitType !== 'equal' && !(uid in nextInputs)) {
        nextInputs[uid] = '';
      }
      return {
        ...prev,
        splitWithIds: nextIds,
        splitInputs: nextInputs,
      };
    });
  };

  const handleSplitTypeChange = (nextType: ExpenseSplitType) => {
    setForm((prev) => {
      if (nextType === prev.splitType) return prev;
      return {
        ...prev,
        splitType: nextType,
        splitInputs:
          nextType === 'equal'
            ? {}
            : buildEvenSplitInputs(nextType, prev.splitWithIds, prev.amount),
      };
    });
  };

  const splitValidation = useMemo(() => {
    const amount = Number(form.amount) || 0;
    if (form.splitType === 'equal') {
      return { valid: true, remaining: 0, label: '' };
    }
    const sum = form.splitWithIds.reduce(
      (acc, uid) => acc + (Number(form.splitInputs[uid]) || 0),
      0
    );
    if (form.splitType === 'exact') {
      const remaining = Math.round((amount - sum) * 100) / 100;
      const valid = amount > 0 && Math.abs(remaining) <= 0.02;
      return {
        valid,
        remaining,
        label:
          Math.abs(remaining) <= 0.02
            ? 'Balanced'
            : remaining > 0
              ? `${formatCurrency(remaining)} left to assign`
              : `${formatCurrency(Math.abs(remaining))} over total`,
      };
    }
    const remaining = Math.round((100 - sum) * 100) / 100;
    const valid = Math.abs(remaining) <= 0.1;
    return {
      valid,
      remaining,
      label:
        Math.abs(remaining) <= 0.1
          ? '100% allocated'
          : remaining > 0
            ? `${remaining.toFixed(1)}% left`
            : `${Math.abs(remaining).toFixed(1)}% over 100%`,
    };
  }, [form.amount, form.splitInputs, form.splitType, form.splitWithIds]);

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const amount = Number(form.amount);
    if (!form.title.trim() || !Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
      onNotify('Enter a description and amount above $0', 'error');
      return;
    }
    if (form.splitWithIds.length === 0) {
      onNotify('Select at least one person to split with', 'error');
      return;
    }
    if (form.date && !isValid(parseISO(form.date))) {
      onNotify('Enter a valid expense date', 'error');
      return;
    }
    if (!splitValidation.valid) {
      onNotify(
        form.splitType === 'exact'
          ? 'Exact amounts must add up to the expense total'
          : 'Percentages must add up to 100%',
        'error'
      );
      return;
    }

    const uniqueSplitIds = Array.from(new Set(form.splitWithIds)).slice(0, 50);
    let splitValues: Record<string, number> | null = null;
    if (form.splitType !== 'equal') {
      splitValues = {};
      for (const uid of uniqueSplitIds) {
        const parsed = Number(form.splitInputs[uid]);
        splitValues[uid] =
          Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : 0;
      }
    }

    const payer = participants.find((p) => p.userId === form.paidById);
    const paidByName = (payer?.displayName || user.displayName || 'Traveler').slice(0, 100);

    setSaving(true);
    try {
      const payload = {
        title: form.title.trim().slice(0, 160),
        amount: Math.round(amount * 100) / 100,
        category: form.category,
        paidById: form.paidById || user.uid,
        paidByName,
        splitWithIds: uniqueSplitIds,
        splitType: form.splitType,
        splitValues,
        date: form.date || todayStr,
        notes: form.notes.trim().slice(0, 400) || null,
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'trips', trip.id, 'expenses', editing.id), payload);
        onNotify('Expense updated', 'success');
      } else {
        await addDoc(collection(db, 'trips', trip.id, 'expenses'), {
          ...payload,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
        onNotify('Expense logged', 'success');
      }
      setIsExpenseOpen(false);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `trips/${trip.id}/expenses`);
      } catch {
        onNotify('Could not save expense', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    try {
      await deleteDoc(doc(db, 'trips', trip.id, 'expenses', expenseId));
      onNotify('Expense removed', 'info');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `trips/${trip.id}/expenses/${expenseId}`);
      } catch {
        onNotify('Only the creator or trip admin can remove this expense', 'error');
      }
    }
  };

  const handleRecordSettlement = async (transfer: SuggestedSettlement) => {
    if (!user) return;
    if (
      transfer.fromUserId === transfer.toUserId ||
      !Number.isFinite(transfer.amount) ||
      transfer.amount <= 0
    ) {
      onNotify('Invalid settlement entry', 'error');
      return;
    }
    try {
      await addDoc(collection(db, 'trips', trip.id, 'settlements'), {
        fromUserId: transfer.fromUserId,
        fromUserName: transfer.fromUserName.slice(0, 100),
        toUserId: transfer.toUserId,
        toUserName: transfer.toUserName.slice(0, 100),
        amount: transfer.amount,
        note: 'Marked settled manually',
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
      onNotify('Settlement recorded', 'success');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `trips/${trip.id}/settlements`);
      } catch {
        onNotify('Could not record settlement', 'error');
      }
    }
  };

  const handleDeleteSettlement = async (settlementId: string) => {
    try {
      await deleteDoc(doc(db, 'trips', trip.id, 'settlements', settlementId));
      onNotify('Settlement removed', 'info');
    } catch (err) {
      try {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `trips/${trip.id}/settlements/${settlementId}`
        );
      } catch {
        onNotify('Only the recorder or trip admin can remove this entry', 'error');
      }
    }
  };

  const handleExportCsv = () => {
    if (expenses.length === 0) {
      onNotify('Log an expense before exporting CSV', 'info');
      return;
    }
    downloadExpensesCsv(trip.name, expenses, participants);
    onNotify('Expense ledger exported', 'success');
  };

  const avgPerPerson = participants.length > 0 ? totalSpent / participants.length : 0;
  const groupBudget = trip.budget * Math.max(participants.length, 1);

  // Pure SVG donut geometry
  const donutRadius = 52;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutSegments = useMemo(() => {
    let offset = 0;
    return categoryTotals.map((entry) => {
      const length = (entry.percentage / 100) * donutCircumference;
      const segment = {
        ...entry,
        color: CATEGORY_META[entry.category]?.color || '#A1A1AA',
        label: CATEGORY_META[entry.category]?.label || entry.category,
        strokeDasharray: `${Math.max(0, length - 1.5)} ${donutCircumference}`,
        strokeDashoffset: -offset,
      };
      offset += length;
      return segment;
    });
  }, [categoryTotals, donutCircumference]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-serif text-3xl italic tracking-tight">Expenses & splits</h3>
          <p className="text-sm text-white/50 mt-1">
            Track equal, exact, or percentage splits and settle balances manually.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={expenses.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-white/15 text-sm text-white/80 hover:text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap disabled:opacity-40"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add expense
          </button>
        </div>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-card p-5">
          <p className="text-xs text-white/50 mb-1">Total logged</p>
          <p className="text-2xl font-mono tabular-nums text-white">{formatCurrency(totalSpent)}</p>
          <p className="text-xs text-white/40 mt-1">
            {expenses.length} {expenses.length === 1 ? 'entry' : 'entries'}
          </p>
        </div>
        <div className="glass-card p-5">
          <p className="text-xs text-white/50 mb-1">Average per traveler</p>
          <p className="text-2xl font-mono tabular-nums text-white">
            {formatCurrency(avgPerPerson)}
          </p>
          <p className="text-xs text-white/40 mt-1">Target {formatCurrency(trip.budget)} pp</p>
        </div>
        <div className="glass-card p-5">
          <p className="text-xs text-white/50 mb-1">Remaining group budget</p>
          <p className="text-2xl font-mono tabular-nums text-white">
            {formatCurrency(Math.max(0, groupBudget - totalSpent))}
          </p>
          <p className="text-xs text-white/40 mt-1">of {formatCurrency(groupBudget)} est. total</p>
        </div>
      </div>

      {/* Spend by category chart */}
      {categoryTotals.length > 0 && (
        <div className="glass-card p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
            <h4 className="font-serif text-xl italic">Spend by category</h4>
            <p className="text-xs font-mono tabular-nums text-white/45">
              {groupBudget > 0
                ? `${Math.min(999, Math.round((totalSpent / groupBudget) * 100))}% of est. group budget`
                : 'No budget set'}
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-[160px_1fr] gap-8 items-center">
            <div className="relative w-36 h-36 mx-auto md:mx-0 shrink-0">
              <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90" aria-hidden="true">
                <circle
                  cx="64"
                  cy="64"
                  r={donutRadius}
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="12"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.category}
                    cx="64"
                    cy="64"
                    r={donutRadius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="12"
                    strokeDasharray={seg.strokeDasharray}
                    strokeDashoffset={seg.strokeDashoffset}
                    strokeLinecap="butt"
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-white/45">
                  Total
                </span>
                <span className="text-sm font-mono tabular-nums text-white font-medium mt-0.5">
                  {formatCurrency(totalSpent)}
                </span>
              </div>
            </div>

            <div className="space-y-3.5">
              {donutSegments.map((seg) => (
                <div key={seg.category} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="inline-flex items-center gap-2 text-white/85">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span>{seg.label}</span>
                      <span className="text-white/40 font-mono">({seg.count})</span>
                    </span>
                    <span className="font-mono tabular-nums text-white/80">
                      {formatCurrency(seg.total)}{' '}
                      <span className="text-white/40">· {Math.round(seg.percentage)}%</span>
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(2, Math.min(100, seg.percentage))}%`,
                        backgroundColor: seg.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Ledger */}
        <div className="lg:col-span-2 space-y-6">
          <div className="glass-card overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.08]">
              <h4 className="font-serif text-xl italic">Expense ledger</h4>
            </div>

            {expenses.length === 0 ? (
              <div className="py-16 px-6 text-center">
                <Receipt className="w-8 h-8 text-brand mx-auto mb-3 opacity-80" />
                <p className="text-sm text-white/60 mb-4">
                  Log hotel deposits, group dinners, or rides to automatically split the tab.
                </p>
                <button
                  onClick={openCreate}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Log first expense
                </button>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {expenses.map((expense) => {
                  const canEdit = trip.adminId === user?.uid || expense.createdBy === user?.uid;
                  const formattedDate =
                    expense.date && isValid(parseISO(expense.date))
                      ? format(parseISO(expense.date), 'MMM d')
                      : expense.date;
                  const splitLabel =
                    expense.splitType === 'exact'
                      ? 'exact split'
                      : expense.splitType === 'percentage'
                        ? 'percentage split'
                        : `${expense.splitWithIds.length} ways`;
                  return (
                    <div
                      key={expense.id}
                      className="px-6 py-4 flex items-start justify-between gap-4 hover:bg-white/[0.02] transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">{expense.title}</p>
                        <p className="text-xs text-white/45 mt-1">
                          Paid by {expense.paidByName} · {splitLabel} · {expense.category} ·{' '}
                          {formattedDate}
                        </p>
                        {expense.notes && (
                          <p className="text-xs text-white/50 mt-1">{expense.notes}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono tabular-nums text-sm font-medium text-white">
                          {formatCurrency(expense.amount)}
                        </span>
                        {canEdit && (
                          <>
                            <button
                              onClick={() => openEdit(expense)}
                              aria-label={`Edit ${expense.title}`}
                              className="p-1.5 text-white/40 hover:text-white transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteExpense(expense.id)}
                              aria-label={`Delete ${expense.title}`}
                              className="p-1.5 text-white/40 hover:text-red-400 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recorded Settlements */}
          {settlements.length > 0 && (
            <div className="glass-card overflow-hidden">
              <div className="px-6 py-4 border-b border-white/[0.08]">
                <h4 className="font-serif text-xl italic">Recorded settlements</h4>
              </div>
              <div className="divide-y divide-white/[0.06]">
                {settlements.map((s) => {
                  const canDelete = trip.adminId === user?.uid || s.createdBy === user?.uid;
                  return (
                    <div
                      key={s.id}
                      className="px-6 py-3.5 flex items-center justify-between gap-4 text-sm"
                    >
                      <div className="flex items-center gap-2 text-white/80 min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="truncate">
                          {s.fromUserName} paid {s.toUserName}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono tabular-nums text-emerald-300">
                          {formatCurrency(s.amount)}
                        </span>
                        {canDelete && (
                          <button
                            onClick={() => handleDeleteSettlement(s.id)}
                            aria-label="Remove settlement"
                            className="p-1.5 text-white/40 hover:text-red-400 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Balances + Suggested Transfers */}
        <div className="space-y-6">
          <div className="glass-card p-6 space-y-4">
            <h4 className="font-serif text-xl italic">Member balances</h4>
            <div className="divide-y divide-white/[0.06]">
              {balances.map((b) => (
                <div
                  key={b.userId}
                  className="py-3 flex items-center justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="text-white truncate">{b.displayName}</p>
                    <p className="text-xs text-white/40 font-mono tabular-nums">
                      Paid {formatCurrency(b.totalPaid)} · Share {formatCurrency(b.totalShare)}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'font-mono tabular-nums text-sm shrink-0',
                      b.netBalance > 0.01
                        ? 'text-emerald-400'
                        : b.netBalance < -0.01
                          ? 'text-amber-300'
                          : 'text-white/50'
                    )}
                  >
                    {b.netBalance > 0.01 ? '+' : ''}
                    {formatCurrency(b.netBalance)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-card p-6 space-y-4">
            <h4 className="font-serif text-xl italic">Suggested settlements</h4>
            {suggested.length === 0 ? (
              <p className="text-sm text-white/50">Everyone is settled up.</p>
            ) : (
              <div className="space-y-3">
                {suggested.map((transfer, idx) => (
                  <div
                    key={`${transfer.fromUserId}-${transfer.toUserId}-${idx}`}
                    className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="flex items-center gap-1.5 text-white min-w-0">
                        <span className="truncate">{transfer.fromUserName}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-white/40 shrink-0" />
                        <span className="truncate">{transfer.toUserName}</span>
                      </span>
                      <span className="font-mono tabular-nums text-brand shrink-0">
                        {formatCurrency(transfer.amount)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRecordSettlement(transfer)}
                      className="w-full py-1.5 rounded-lg border border-white/15 text-xs font-medium text-white/80 hover:text-white hover:bg-white/[0.06] transition-colors"
                    >
                      Mark settled
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {isExpenseOpen && (
        <Modal
          title={editing ? 'Edit expense' : 'Log shared expense'}
          onClose={() => setIsExpenseOpen(false)}
        >
          <form onSubmit={handleSaveExpense} className="space-y-4">
            <div>
              <label htmlFor="exp-title" className="field-label">
                Description
              </label>
              <input
                id="exp-title"
                required
                autoFocus
                maxLength={160}
                placeholder="e.g. Welcome dinner or villa deposit"
                className="field-input"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="exp-amount" className="field-label">
                  Amount ($)
                </label>
                <input
                  id="exp-amount"
                  required
                  type="number"
                  min={0.01}
                  max={1000000}
                  step="0.01"
                  placeholder="120.00"
                  className="field-input font-mono tabular-nums"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="exp-cat" className="field-label">
                  Category
                </label>
                <select
                  id="exp-cat"
                  className="field-input bg-[#121214]"
                  value={form.category}
                  onChange={(e) =>
                    setForm({ ...form, category: e.target.value as ExpenseCategory })
                  }
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="exp-date" className="field-label">
                  Date
                </label>
                <input
                  id="exp-date"
                  type="date"
                  className="field-input font-mono tabular-nums"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                />
              </div>
            </div>

            <div>
              <label htmlFor="exp-payer" className="field-label">
                Paid by
              </label>
              <select
                id="exp-payer"
                className="field-input bg-[#121214]"
                value={form.paidById}
                onChange={(e) => setForm({ ...form, paidById: e.target.value })}
              >
                {participants.map((p) => (
                  <option key={p.userId} value={p.userId}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="field-label mb-0">Split method</span>
                <div className="inline-flex rounded-full border border-white/15 p-0.5 bg-white/[0.02]">
                  {SPLIT_TYPES.map((st) => (
                    <button
                      key={st.value}
                      type="button"
                      onClick={() => handleSplitTypeChange(st.value)}
                      className={cn(
                        'px-3 py-1 rounded-full text-xs font-medium transition-colors',
                        form.splitType === st.value
                          ? 'bg-brand text-white'
                          : 'text-white/55 hover:text-white'
                      )}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {participants.map((p) => {
                  const active = form.splitWithIds.includes(p.userId);
                  return (
                    <button
                      key={p.userId}
                      type="button"
                      onClick={() => toggleSplitMember(p.userId)}
                      className={cn(
                        'px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors',
                        active
                          ? 'bg-brand/15 border-brand/60 text-white'
                          : 'bg-white/[0.02] border-white/10 text-white/50 hover:text-white'
                      )}
                    >
                      {p.displayName}
                    </button>
                  );
                })}
              </div>

              {form.splitType !== 'equal' && (
                <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span
                      className={cn(
                        'font-mono tabular-nums',
                        splitValidation.valid ? 'text-emerald-400' : 'text-amber-300'
                      )}
                    >
                      {splitValidation.label}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          splitInputs: buildEvenSplitInputs(
                            prev.splitType,
                            prev.splitWithIds,
                            prev.amount
                          ),
                        }))
                      }
                      className="text-brand hover:underline font-medium"
                    >
                      Distribute evenly
                    </button>
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                    {form.splitWithIds.map((uid) => {
                      const member = participants.find((p) => p.userId === uid);
                      return (
                        <div key={uid} className="flex items-center justify-between gap-3">
                          <span className="text-xs text-white/80 truncate">
                            {member?.displayName || 'Traveler'}
                          </span>
                          <div className="relative w-28 shrink-0">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              placeholder="0.00"
                              aria-label={`${form.splitType === 'exact' ? 'Amount' : 'Percentage'} for ${member?.displayName || 'Traveler'}`}
                              className="w-full px-2.5 py-1.5 pr-6 rounded-lg bg-[#121214] border border-white/15 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-brand"
                              value={form.splitInputs[uid] ?? ''}
                              onChange={(e) =>
                                setForm((prev) => ({
                                  ...prev,
                                  splitInputs: {
                                    ...prev.splitInputs,
                                    [uid]: e.target.value,
                                  },
                                }))
                              }
                            />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-white/40 pointer-events-none">
                              {form.splitType === 'exact' ? '$' : '%'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="exp-notes" className="field-label">
                Notes (optional)
              </label>
              <input
                id="exp-notes"
                maxLength={400}
                placeholder="Receipt details or split context"
                className="field-input"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setIsExpenseOpen(false)}
                className="px-4 py-2 text-sm text-white/60 hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors disabled:opacity-50"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                {editing ? 'Save changes' : 'Save expense'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
