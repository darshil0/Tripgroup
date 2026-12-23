import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { format, formatDistanceToNow, isValid, parseISO } from 'date-fns';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Calendar,
  CalendarDays,
  Download,
  FileText,
  ListChecks,
  Loader2,
  LogOut,
  Luggage,
  MessageSquare,
  Receipt,
  Settings,
  Share2,
  Shield,
  Sparkles,
  Ticket,
  TrendingUp,
  UserMinus,
  Users,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from './AuthContext';
import { db, handleFirestoreError, normalizeData, OperationType } from '../lib/firebase';
import { getTripCountdown } from '../lib/countdown';
import { calculateMemberBalances, formatCurrency } from '../lib/expenses';
import { getInitials } from '../lib/security';
import { cn } from '../lib/utils';
import { APP_CONFIG } from '../constants';
import { getTripSummary, type TripSummaryResult } from '../services/geminiService';
import type {
  Booking,
  Expense,
  ItineraryItem,
  Message,
  PackingItem,
  Participant,
  Poll,
  Settlement,
  Task,
  Trip,
  TripDocument,
} from '../types';
import { TripSettingsModal } from './TripSettingsModal';
import { ExportTripModal } from './ExportTripModal';
import { ItineraryTab } from './trip/ItineraryTab';
import { BookingsTab } from './trip/BookingsTab';
import { PackingTab } from './trip/PackingTab';
import { PollsTab } from './trip/PollsTab';
import { ExpensesTab } from './trip/ExpensesTab';
import { TasksTab } from './trip/TasksTab';
import { ChatTab } from './trip/ChatTab';
import { DocumentsTab } from './trip/DocumentsTab';
import { Toast, type ToastMessage, type ToastType } from './Toast';

type TabId =
  | 'overview'
  | 'itinerary'
  | 'bookings'
  | 'packing'
  | 'polls'
  | 'expenses'
  | 'tasks'
  | 'chat'
  | 'docs';

const TABS: { id: TabId; label: string; icon: typeof TrendingUp }[] = [
  { id: 'overview', label: 'Overview', icon: TrendingUp },
  { id: 'itinerary', label: 'Itinerary', icon: CalendarDays },
  { id: 'bookings', label: 'Bookings', icon: Ticket },
  { id: 'packing', label: 'Packing', icon: Luggage },
  { id: 'polls', label: 'Polls', icon: BarChart3 },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'tasks', label: 'Tasks', icon: ListChecks },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'docs', label: 'Docs', icon: FileText },
];

interface ActivityEntry {
  id: string;
  tab: TabId;
  label: string;
  detail: string;
  timestamp: number;
}

function maxTimestamp(values: (number | undefined)[]): number {
  let max = 0;
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v) && v > max) {
      max = v;
    }
  }
  return max;
}

function readSeenMap(storageKey: string): Record<string, number> | null {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : null;
  } catch {
    return null;
  }
}

function writeSeenMap(storageKey: string, map: Record<string, number>): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private-browsing failures
  }
}

export function TripDetail({ trip: initialTrip, onBack }: { trip: Trip; onBack: () => void }) {
  const { user, authReady } = useAuth();
  const [trip, setTrip] = useState<Trip>(initialTrip);
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [participants, setParticipants] = useState<Participant[]>([]);
  const [itinerary, setItinerary] = useState<ItineraryItem[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [packing, setPacking] = useState<PackingItem[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [documents, setDocuments] = useState<TripDocument[]>([]);
  const [listenerError, setListenerError] = useState<string | null>(null);

  // Member removal / leave inline confirmation state
  const [confirmRemoveUid, setConfirmRemoveUid] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [memberActionBusy, setMemberActionBusy] = useState(false);

  // AI trip recap state
  const [summary, setSummary] = useState<TripSummaryResult | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  // Unread tab tracking persisted per user & trip in localStorage
  const seenStorageKey = user?.uid ? `tripgroup_seen_${initialTrip.id}_${user.uid}` : null;
  const [seenMap, setSeenMap] = useState<Record<string, number>>({});

  const notify = (message: string, type: ToastType = 'info') => {
    setToast({ message, type });
  };

  useEffect(() => {
    setTrip(initialTrip);
    setListenerError(null);
    setSummary(null);
    setConfirmRemoveUid(null);
    setConfirmLeave(false);
  }, [initialTrip.id]);

  useEffect(() => {
    if (!seenStorageKey) return;
    const existing = readSeenMap(seenStorageKey);
    if (existing) {
      setSeenMap(existing);
    } else {
      const now = Date.now();
      const seeded: Record<string, number> = {};
      for (const t of TABS) seeded[t.id] = now;
      writeSeenMap(seenStorageKey, seeded);
      setSeenMap(seeded);
    }
  }, [seenStorageKey]);

  const markTabSeen = (tabId: TabId) => {
    if (!seenStorageKey) return;
    setSeenMap((prev) => {
      const next = { ...prev, [tabId]: Date.now() };
      writeSeenMap(seenStorageKey, next);
      return next;
    });
  };

  const selectTab = (tabId: TabId) => {
    setActiveTab(tabId);
    markTabSeen(tabId);
  };

  useEffect(() => {
    if (!authReady || !user?.uid) return;

    const tripId = initialTrip.id;
    const onListenerError = (err: unknown, op: OperationType, path: string) => {
      try {
        handleFirestoreError(err, op, path);
      } catch {
        setListenerError(
          (prev) => prev || 'Some trip data could not sync. Check your connection or access.'
        );
      }
    };

    const unsubTrip = onSnapshot(
      doc(db, 'trips', tripId),
      (snap) => {
        if (snap.exists()) {
          setTrip(normalizeData<Trip>({ id: snap.id, ...snap.data() }));
        }
      },
      (err) => onListenerError(err, OperationType.GET, `trips/${tripId}`)
    );

    const unsubParticipants = onSnapshot(
      query(collection(db, 'trips', tripId, 'participants'), limit(50)),
      (snap) => {
        setParticipants(
          snap.docs.map((d) => normalizeData<Participant>({ id: d.id, ...d.data() }))
        );
      },
      (err) => onListenerError(err, OperationType.LIST, `trips/${tripId}/participants`)
    );

    const unsubItinerary = onSnapshot(
      query(collection(db, 'trips', tripId, 'itinerary'), limit(200)),
      (snap) => {
        setItinerary(snap.docs.map((d) => normalizeData<ItineraryItem>({ id: d.id, ...d.data() })));
      },
      (err) => onListenerError(err, OperationType.LIST, `trips/${tripId}/itinerary`)
    );

    const unsubBookings = onSnapshot(
      query(collection(db, 'trips', tripId, 'bookings'), limit(100)),
      (snap) => {
        setBookings(snap.docs.map((d) => normalizeData<Booking>({ id: d.id, ...d.data() })));
      },
      (err) => onListenerError(err, OperationType.LIST, `trips/${tripId}/bookings`)
    );

    const unsubPacking = onSnapshot(
      query(collection(db, 'trips', tripId, 'packing'), limit(200)),
      (snap) => {
        setPacking(snap.docs.map((d) => normalizeData<PackingItem>({ id: d.id, ...d.data() })));
      },
      (err) => onListenerError(err, OperationType.LIST, `trips/${tripId}/packing`)
    );

    const unsubPolls = onSnapshot(
      query(collection(db, 'trips', tripId, 'polls'), limit(50)),
      (snap) => {
        setPolls(
          snap.docs
            .map((d) => normalizeData<Poll>({ id: d.id, ...d.data() }))
            .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        );
      },
      (err) => onListenerError(err, OperationType.LIST, `trips/${tripId}/polls`)
    );

    const unsubExpenses = onSnapshot(
      query(collection(db, 'trips', tripId, 'expenses'), limit(200)),
      (snap) => {
        setExpenses(
          snap.docs
            .map((d) => normalizeData<Expense>({ id: d.id, ...d.data() }))
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        );
      },
      (err) => onListenerError(err, OperationType.LIST, `trips/${tripId}/expenses`)
    );

    const unsubSettlements = onSnapshot(
      query(collection(db, 'trips', tripId, 'settlements'), limit(200)),
      (snap) => {
        setSettlements(
          snap.docs
            .map((d) => normalizeData<Settlement>({ id: d.id, ...d.data() }))
            .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        );
      },
      (err) => onListenerError(err, OperationType.LIST, `trips/${tripId}/settlements`)
    );

    const unsubTasks = onSnapshot(
      query(collection(db, 'trips', tripId, 'tasks'), limit(200)),
      (snap) => {
        setTasks(snap.docs.map((d) => normalizeData<Task>({ id: d.id, ...d.data() })));
      },
      (err) => onListenerError(err, OperationType.LIST, `trips/${tripId}/tasks`)
    );

    const unsubMessages = onSnapshot(
      query(collection(db, 'trips', tripId, 'messages'), orderBy('createdAt', 'asc'), limit(200)),
      (snap) => {
        setMessages(snap.docs.map((d) => normalizeData<Message>({ id: d.id, ...d.data() })));
      },
      (err) => onListenerError(err, OperationType.LIST, `trips/${tripId}/messages`)
    );

    const unsubDocs = onSnapshot(
      query(collection(db, 'trips', tripId, 'documents'), limit(100)),
      (snap) => {
        setDocuments(
          snap.docs
            .map((d) => normalizeData<TripDocument>({ id: d.id, ...d.data() }))
            .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        );
      },
      (err) => onListenerError(err, OperationType.LIST, `trips/${tripId}/documents`)
    );

    return () => {
      unsubTrip();
      unsubParticipants();
      unsubItinerary();
      unsubBookings();
      unsubPacking();
      unsubPolls();
      unsubExpenses();
      unsubSettlements();
      unsubTasks();
      unsubMessages();
      unsubDocs();
    };
  }, [authReady, user?.uid, initialTrip.id]);

  // Latest timestamp per tab for unread dot indicators
  const tabLatestTimestamps = useMemo<Record<TabId, number>>(
    () => ({
      overview: 0,
      itinerary: maxTimestamp(itinerary.map((i) => i.updatedAt || i.createdAt)),
      bookings: maxTimestamp(bookings.map((b) => b.updatedAt || b.createdAt)),
      packing: maxTimestamp(packing.map((p) => p.updatedAt || p.createdAt)),
      polls: maxTimestamp(polls.map((p) => p.createdAt)),
      expenses: maxTimestamp([
        ...expenses.map((e) => e.updatedAt || e.createdAt),
        ...settlements.map((s) => s.createdAt),
      ]),
      tasks: maxTimestamp(tasks.map((t) => t.updatedAt || t.createdAt)),
      chat: maxTimestamp(messages.map((m) => m.createdAt)),
      docs: maxTimestamp(documents.map((d) => d.createdAt)),
    }),
    [itinerary, bookings, packing, polls, expenses, settlements, tasks, messages, documents]
  );

  // Keep the currently open tab marked seen as new live updates arrive
  useEffect(() => {
    if (!seenStorageKey || activeTab === 'overview') return;
    const latest = tabLatestTimestamps[activeTab];
    if (latest <= 0) return;
    setSeenMap((prev) => {
      if (latest <= (prev[activeTab] || 0)) return prev;
      const next = { ...prev, [activeTab]: latest };
      writeSeenMap(seenStorageKey, next);
      return next;
    });
  }, [activeTab, seenStorageKey, tabLatestTimestamps]);

  // Synthesize recent activity feed client-side across existing live listeners
  const recentActivity = useMemo<ActivityEntry[]>(() => {
    const entries: ActivityEntry[] = [];

    for (const p of participants) {
      if (p.joinedAt) {
        entries.push({
          id: `join-${p.userId}`,
          tab: 'overview',
          label: `${p.displayName} joined the trip`,
          detail: 'Roster',
          timestamp: p.joinedAt,
        });
      }
    }
    for (const item of itinerary) {
      const ts = item.updatedAt || item.createdAt;
      if (ts) {
        entries.push({
          id: `itin-${item.id}`,
          tab: 'itinerary',
          label: item.title,
          detail: `Itinerary · Day ${item.dayNumber}`,
          timestamp: ts,
        });
      }
    }
    for (const b of bookings) {
      const ts = b.updatedAt || b.createdAt;
      if (ts) {
        entries.push({
          id: `bk-${b.id}`,
          tab: 'bookings',
          label: b.title,
          detail: `Booking · ${b.type}`,
          timestamp: ts,
        });
      }
    }
    for (const item of packing) {
      const ts = item.updatedAt || item.createdAt;
      if (ts) {
        entries.push({
          id: `pack-${item.id}`,
          tab: 'packing',
          label: item.packed ? `Packed ${item.name}` : `Added ${item.name}`,
          detail: 'Packing',
          timestamp: ts,
        });
      }
    }
    for (const p of polls) {
      if (p.createdAt) {
        entries.push({
          id: `poll-${p.id}`,
          tab: 'polls',
          label: p.question,
          detail: p.closed ? 'Poll closed' : 'Poll open',
          timestamp: p.createdAt,
        });
      }
    }
    for (const e of expenses) {
      const ts = e.updatedAt || e.createdAt;
      if (ts) {
        entries.push({
          id: `exp-${e.id}`,
          tab: 'expenses',
          label: `${e.title} · ${formatCurrency(e.amount)}`,
          detail: `Paid by ${e.paidByName}`,
          timestamp: ts,
        });
      }
    }
    for (const s of settlements) {
      if (s.createdAt) {
        entries.push({
          id: `set-${s.id}`,
          tab: 'expenses',
          label: `${s.fromUserName} paid ${s.toUserName} ${formatCurrency(s.amount)}`,
          detail: 'Settlement',
          timestamp: s.createdAt,
        });
      }
    }
    for (const t of tasks) {
      const ts = t.updatedAt || t.createdAt;
      if (ts) {
        entries.push({
          id: `task-${t.id}`,
          tab: 'tasks',
          label: t.completed ? `Completed: ${t.title}` : t.title,
          detail: 'Tasks',
          timestamp: ts,
        });
      }
    }
    for (const m of messages) {
      if (m.createdAt) {
        entries.push({
          id: `msg-${m.id}`,
          tab: 'chat',
          label: `${m.userName}: ${m.text}`,
          detail: 'Chat',
          timestamp: m.createdAt,
        });
      }
    }
    for (const d of documents) {
      if (d.createdAt) {
        entries.push({
          id: `doc-${d.id}`,
          tab: 'docs',
          label: d.name,
          detail: 'Docs',
          timestamp: d.createdAt,
        });
      }
    }

    return entries.sort((a, b) => b.timestamp - a.timestamp).slice(0, 8);
  }, [
    participants,
    itinerary,
    bookings,
    packing,
    polls,
    expenses,
    settlements,
    tasks,
    messages,
    documents,
  ]);

  const countdown = useMemo(
    () => getTripCountdown(trip.startDate, trip.endDate),
    [trip.startDate, trip.endDate]
  );

  const totalSpent = useMemo(
    () => expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    [expenses]
  );

  const balances = useMemo(
    () => calculateMemberBalances(participants, expenses, settlements),
    [participants, expenses, settlements]
  );

  const myBalance = useMemo(
    () => balances.find((b) => b.userId === user?.uid)?.netBalance ?? 0,
    [balances, user?.uid]
  );

  const dateRangeLabel = useMemo(() => {
    if (!trip.startDate) return 'Dates TBD';
    const start = parseISO(trip.startDate);
    if (!isValid(start)) return 'Dates TBD';
    const startText = format(start, 'MMM d, yyyy');
    if (trip.endDate) {
      const end = parseISO(trip.endDate);
      if (isValid(end)) {
        return `${format(start, 'MMM d')} – ${format(end, 'MMM d, yyyy')}`;
      }
    }
    return startText;
  }, [trip.startDate, trip.endDate]);

  const isAdmin = trip.adminId === user?.uid;

  const copyInviteLink = async () => {
    if (!trip.inviteCode) {
      notify('Open Trip Settings to generate an invite link', 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/join/${trip.inviteCode}`);
      notify('Invite link copied', 'success');
    } catch {
      notify('Could not copy invite link', 'error');
    }
  };

  const removeMemberAtomic = async (targetUid: string, isSelfLeave: boolean) => {
    if (!user) return;
    if (targetUid === trip.adminId) {
      notify('Trip admin cannot leave or be removed', 'error');
      return;
    }

    const nextParticipantIds = trip.participantIds.filter((id) => id !== targetUid);
    if (nextParticipantIds.length === trip.participantIds.length) {
      setConfirmRemoveUid(null);
      setConfirmLeave(false);
      return;
    }

    setMemberActionBusy(true);
    try {
      const batch = writeBatch(db);
      const tripRef = doc(db, 'trips', trip.id);
      const participantRef = doc(db, 'trips', trip.id, 'participants', targetUid);

      batch.update(tripRef, {
        participantIds: nextParticipantIds,
        participantCount: nextParticipantIds.length,
        updatedAt: serverTimestamp(),
      });
      batch.delete(participantRef);

      if (trip.inviteCode) {
        const inviteRef = doc(db, 'invites', trip.inviteCode);
        const inviteSnap = await getDoc(inviteRef);
        if (inviteSnap.exists()) {
          const inviteCount = Number(inviteSnap.data()?.participantCount) || 0;
          if (inviteCount > 1 && inviteCount - 1 === nextParticipantIds.length) {
            batch.update(inviteRef, {
              participantCount: nextParticipantIds.length,
            });
          } else if (!isSelfLeave && inviteCount !== nextParticipantIds.length) {
            batch.update(inviteRef, {
              participantCount: Math.max(1, nextParticipantIds.length),
            });
          }
        }
      }

      await batch.commit();
      setConfirmRemoveUid(null);
      setConfirmLeave(false);

      if (isSelfLeave) {
        onBack();
      } else {
        notify('Traveler removed from trip', 'info');
      }
    } catch (err) {
      try {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `trips/${trip.id}/participants/${targetUid}`
        );
      } catch {
        notify(
          isSelfLeave ? 'Could not leave trip right now' : 'Could not remove traveler',
          'error'
        );
      }
    } finally {
      setMemberActionBusy(false);
    }
  };

  const completedTasks = tasks.filter((t) => t.completed).length;
  const openPolls = polls.filter((p) => !p.closed).length;
  const packedCount = packing.filter((p) => p.packed).length;

  const handleGenerateSummary = async () => {
    setSummaryLoading(true);
    try {
      const highlights = [...itinerary]
        .sort(
          (a, b) =>
            a.dayNumber - b.dayNumber || (a.time || '99:99').localeCompare(b.time || '99:99')
        )
        .slice(0, 8)
        .map((item) => `Day ${item.dayNumber}: ${item.title}`);

      const result = await getTripSummary({
        tripName: trip.name,
        destination: trip.destination,
        startDate: trip.startDate || undefined,
        endDate: trip.endDate || undefined,
        participantCount: participants.length || trip.participantCount,
        budgetPerPerson: trip.budget,
        totalSpent,
        itineraryCount: itinerary.length,
        bookingsCount: bookings.length,
        openPolls,
        completedTasks,
        totalTasks: tasks.length,
        packedCount,
        totalPacking: packing.length,
        itineraryHighlights: highlights,
      });
      setSummary(result);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not generate trip recap', 'error');
    } finally {
      setSummaryLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050505] border-grid">
      <AnimatePresence>
        {toast && (
          <Toast message={toast.message} type={toast.type} onClear={() => setToast(null)} />
        )}
      </AnimatePresence>

      {/* Header */}
      <header className="relative overflow-hidden border-b border-white/[0.08]">
        <div className="absolute inset-0 atmosphere opacity-70" />
        <div className="max-w-7xl mx-auto px-6 pt-8 pb-10 relative z-10">
          <div className="flex items-center justify-between gap-4 mb-10">
            <button
              onClick={onBack}
              className="inline-flex items-center gap-2 text-sm text-white/60 hover:text-white transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              All trips
            </button>

            <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsExportOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-white/15 text-sm text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                Export
              </button>
              <button
                onClick={copyInviteLink}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-white/15 text-sm text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap"
              >
                <Share2 className="w-4 h-4" />
                Copy invite
              </button>
              {isAdmin && (
                <button
                  onClick={() => setIsSettingsOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-white/15 text-sm text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                >
                  <Settings className="w-4 h-4" />
                  Settings
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div>
              <p className="text-xs font-mono text-white/55 mb-2 capitalize">
                {trip.status} · {trip.destination}
              </p>
              <h1 className="editorial-title text-4xl sm:text-5xl md:text-6xl text-gradient">
                {trip.name}
              </h1>
              <p className="text-sm text-white/60 mt-4 font-mono tabular-nums flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-brand" />
                  {dateRangeLabel}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-brand" />
                  {participants.length || trip.participantCount} / {trip.groupSize} travelers
                </span>
              </p>
            </div>

            <div className="glass-card px-6 py-4 min-w-[200px] lg:text-right shrink-0">
              <p className="text-xs font-mono text-brand">{countdown.detail}</p>
              <p className="font-serif text-2xl md:text-3xl italic text-white mt-0.5 tabular-nums">
                {countdown.label}
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Tab Navigation */}
      <nav
        aria-label="Trip sections"
        className="border-b border-white/[0.08] bg-[#050505]/90 backdrop-blur-md sticky top-0 z-20"
      >
        <div className="max-w-7xl mx-auto px-6 flex items-center gap-1 overflow-x-auto custom-scrollbar">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const hasUnread =
              !active &&
              tab.id !== 'overview' &&
              tabLatestTimestamps[tab.id] > (seenMap[tab.id] || 0);
            return (
              <button
                key={tab.id}
                onClick={() => selectTab(tab.id)}
                className={cn(
                  'relative inline-flex items-center gap-2 px-4 py-3.5 border-b-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0',
                  active
                    ? 'border-brand text-white'
                    : 'border-transparent text-white/50 hover:text-white/85'
                )}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
                {hasUnread && (
                  <span
                    aria-label="New updates"
                    className="w-1.5 h-1.5 rounded-full bg-brand shrink-0"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Active Tab Content */}
      <main className="max-w-7xl mx-auto px-6 py-10 pb-20">
        {listenerError && (
          <div
            role="alert"
            className="mb-6 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-between gap-4 text-sm text-red-200"
          >
            <span>{listenerError}</span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="text-xs font-medium underline hover:text-white shrink-0"
            >
              Reload
            </button>
          </div>
        )}
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16 }}
        >
          {activeTab === 'overview' && (
            <div className="space-y-8">
              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <button
                  type="button"
                  onClick={() => selectTab('expenses')}
                  className="glass-card p-5 text-left hover:border-brand/50 transition-colors"
                >
                  <p className="text-xs text-white/50 mb-1">Total expenses</p>
                  <p className="text-2xl font-mono tabular-nums text-white">
                    {formatCurrency(totalSpent)}
                  </p>
                  <p className="text-xs text-white/40 mt-1">
                    {expenses.length} logged · budget {formatCurrency(trip.budget)} pp
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => selectTab('bookings')}
                  className="glass-card p-5 text-left hover:border-brand/50 transition-colors"
                >
                  <p className="text-xs text-white/50 mb-1">Bookings & stops</p>
                  <p className="text-2xl font-mono tabular-nums text-white">
                    {bookings.length} / {itinerary.length}
                  </p>
                  <p className="text-xs text-white/40 mt-1">
                    {bookings.length} reserved · {itinerary.length} planned
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => selectTab('packing')}
                  className="glass-card p-5 text-left hover:border-brand/50 transition-colors"
                >
                  <p className="text-xs text-white/50 mb-1">Packing ready</p>
                  <p className="text-2xl font-mono tabular-nums text-white">
                    {packedCount}/{packing.length}
                  </p>
                  <p className="text-xs text-white/40 mt-1">
                    {completedTasks}/{tasks.length} tasks done
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => selectTab('polls')}
                  className="glass-card p-5 text-left hover:border-brand/50 transition-colors"
                >
                  <p className="text-xs text-white/50 mb-1">Open polls</p>
                  <p className="text-2xl font-mono tabular-nums text-white">{openPolls}</p>
                  <p className="text-xs text-white/40 mt-1">{polls.length} total votes</p>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 space-y-6">
                  {/* AI Trip Recap Card */}
                  <div className="glass-card p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-brand" />
                        <h2 className="font-serif text-2xl italic">AI trip recap</h2>
                      </div>
                      <button
                        type="button"
                        onClick={handleGenerateSummary}
                        disabled={summaryLoading}
                        className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-brand/40 text-xs font-medium text-brand hover:bg-brand/10 transition-colors disabled:opacity-50 whitespace-nowrap"
                      >
                        {summaryLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        {summary ? 'Refresh recap' : 'Generate recap'}
                      </button>
                    </div>

                    {!summary ? (
                      <p className="text-sm text-white/50">
                        Generate a crisp readiness snapshot covering your schedule, open polls,
                        packing progress, and budget pace.
                      </p>
                    ) : (
                      <div className="space-y-4 pt-1">
                        <div>
                          <h3 className="text-base font-medium text-white">{summary.headline}</h3>
                          <p className="text-sm text-white/65 mt-1 leading-relaxed">
                            {summary.overview}
                          </p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {summary.highlights.length > 0 && (
                            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.08]">
                              <p className="text-[11px] font-mono uppercase tracking-wider text-emerald-400 mb-2">
                                Highlights
                              </p>
                              <ul className="space-y-1.5 text-xs text-white/75 list-disc list-inside">
                                {summary.highlights.map((h, i) => (
                                  <li key={i}>{h}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {summary.reminders.length > 0 && (
                            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.08]">
                              <p className="text-[11px] font-mono uppercase tracking-wider text-amber-300 mb-2">
                                Before you go
                              </p>
                              <ul className="space-y-1.5 text-xs text-white/75 list-disc list-inside">
                                {summary.reminders.map((r, i) => (
                                  <li key={i}>{r}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                        {summary.budgetNote && (
                          <p className="text-xs font-mono text-white/55 border-t border-white/[0.08] pt-3">
                            {summary.budgetNote}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Upcoming Itinerary Preview */}
                  <div className="glass-card p-6">
                    <div className="flex items-baseline justify-between gap-4 mb-5">
                      <h2 className="font-serif text-2xl italic">Up next</h2>
                      <button
                        onClick={() => selectTab('itinerary')}
                        className="text-xs text-brand hover:underline whitespace-nowrap"
                      >
                        Open itinerary
                      </button>
                    </div>
                    {itinerary.length === 0 ? (
                      <p className="text-sm text-white/50">
                        No stops added yet. Build a day-by-day plan or ask AI for a starter draft in
                        the Itinerary tab.
                      </p>
                    ) : (
                      <div className="divide-y divide-white/[0.06]">
                        {[...itinerary]
                          .sort(
                            (a, b) =>
                              a.dayNumber - b.dayNumber ||
                              (a.time || '99:99').localeCompare(b.time || '99:99')
                          )
                          .slice(0, 4)
                          .map((item) => (
                            <div key={item.id} className="py-3 flex items-baseline gap-4 text-sm">
                              <span className="font-mono tabular-nums text-brand shrink-0 w-24">
                                Day {item.dayNumber}
                                {item.time ? ` · ${item.time}` : ''}
                              </span>
                              <span className="text-white truncate flex-1">{item.title}</span>
                              {item.location && (
                                <span className="text-xs text-white/40 hidden sm:inline truncate max-w-[180px]">
                                  {item.location}
                                </span>
                              )}
                            </div>
                          ))}
                      </div>
                    )}
                  </div>

                  {/* Balance snapshot */}
                  <div className="glass-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="font-serif text-2xl italic">Your balance</h2>
                      <p className="text-sm text-white/55 mt-1">
                        {Math.abs(myBalance) <= 0.01
                          ? 'You are all settled up across logged expenses.'
                          : myBalance > 0
                            ? `You are owed ${formatCurrency(myBalance)} by the group.`
                            : `You owe ${formatCurrency(Math.abs(myBalance))} across shared expenses.`}
                      </p>
                    </div>
                    <button
                      onClick={() => selectTab('expenses')}
                      className="px-5 py-2.5 rounded-full border border-white/15 text-sm text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                    >
                      View splits
                    </button>
                  </div>

                  {/* Travel insurance info card */}
                  <div className="glass-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <Shield className="w-5 h-5 text-brand shrink-0 mt-0.5" />
                      <div>
                        <h3 className="text-sm font-medium text-white">Travel protection option</h3>
                        <p className="text-xs text-white/50 mt-1">
                          Estimated coverage starts around ${APP_CONFIG.INSURANCE_PRICE} per person
                          through third-party providers.
                        </p>
                      </div>
                    </div>
                    <a
                      href="https://www.worldnomads.com/travel-insurance"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-medium text-brand hover:underline whitespace-nowrap shrink-0"
                    >
                      Compare policies
                    </a>
                  </div>
                </div>

                {/* Right column: Travelers Roster + Activity Feed */}
                <div className="space-y-6">
                  <div className="glass-card p-6 h-fit">
                    <div className="flex items-baseline justify-between gap-3 mb-5">
                      <h2 className="font-serif text-2xl italic">Travelers</h2>
                      <span className="text-xs font-mono tabular-nums text-white/45">
                        {participants.length} / {trip.groupSize}
                      </span>
                    </div>
                    <div className="divide-y divide-white/[0.06]">
                      {participants.map((p) => {
                        const canRemove = isAdmin && p.userId !== trip.adminId;
                        const confirmingThis = confirmRemoveUid === p.userId;
                        return (
                          <div key={p.userId} className="py-3 flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center overflow-hidden text-xs font-medium text-white/80 shrink-0">
                              {p.photoURL ? (
                                <img
                                  src={p.photoURL}
                                  alt={p.displayName}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                getInitials(p.displayName)
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm text-white truncate">{p.displayName}</p>
                              <p className="text-xs text-white/45 capitalize">{p.role}</p>
                            </div>
                            {canRemove && !confirmingThis && (
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveUid(p.userId)}
                                aria-label={`Remove ${p.displayName}`}
                                className="p-1.5 text-white/35 hover:text-red-400 transition-colors shrink-0"
                              >
                                <UserMinus className="w-4 h-4" />
                              </button>
                            )}
                            {canRemove && confirmingThis && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={memberActionBusy}
                                  onClick={() => removeMemberAtomic(p.userId, false)}
                                  className="px-2.5 py-1 rounded-full bg-red-500/20 border border-red-500/40 text-[11px] font-medium text-red-200 hover:bg-red-500/30 transition-colors disabled:opacity-50"
                                >
                                  Remove
                                </button>
                                <button
                                  type="button"
                                  disabled={memberActionBusy}
                                  onClick={() => setConfirmRemoveUid(null)}
                                  className="px-2 py-1 text-[11px] text-white/50 hover:text-white transition-colors"
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-5 space-y-2.5">
                      <button
                        onClick={copyInviteLink}
                        className="w-full py-2.5 rounded-xl border border-white/15 text-xs font-medium text-white hover:bg-white/[0.06] transition-colors"
                      >
                        Copy invite link
                      </button>

                      {!isAdmin && user && trip.participantIds.includes(user.uid) && (
                        <div className="pt-1">
                          {!confirmLeave ? (
                            <button
                              type="button"
                              onClick={() => setConfirmLeave(true)}
                              className="w-full py-2 rounded-xl text-xs text-white/45 hover:text-red-300 hover:bg-red-500/10 inline-flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                              Leave trip
                            </button>
                          ) : (
                            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 space-y-2.5">
                              <p className="text-xs text-red-100">
                                Leave <span className="font-medium">{trip.name}</span>? You will
                                need a fresh invite link to rejoin.
                              </p>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={memberActionBusy}
                                  onClick={() => removeMemberAtomic(user.uid, true)}
                                  className="flex-1 py-1.5 rounded-lg bg-red-500/25 border border-red-400/40 text-xs font-medium text-red-100 hover:bg-red-500/35 transition-colors disabled:opacity-50"
                                >
                                  {memberActionBusy ? 'Leaving...' : 'Confirm leave'}
                                </button>
                                <button
                                  type="button"
                                  disabled={memberActionBusy}
                                  onClick={() => setConfirmLeave(false)}
                                  className="px-3 py-1.5 text-xs text-white/60 hover:text-white transition-colors"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Activity Feed */}
                  <div className="glass-card p-6 h-fit">
                    <div className="flex items-center gap-2 mb-4">
                      <Activity className="w-4 h-4 text-brand" />
                      <h2 className="font-serif text-2xl italic">Recent activity</h2>
                    </div>
                    {recentActivity.length === 0 ? (
                      <p className="text-sm text-white/45">
                        Updates across itinerary, bookings, expenses, and chat will appear here.
                      </p>
                    ) : (
                      <div className="divide-y divide-white/[0.06]">
                        {recentActivity.map((entry) => (
                          <button
                            key={entry.id}
                            type="button"
                            onClick={() => selectTab(entry.tab)}
                            className="w-full py-2.5 text-left hover:bg-white/[0.02] transition-colors rounded px-1 -mx-1"
                          >
                            <p className="text-xs text-white/85 truncate">{entry.label}</p>
                            <p className="text-[11px] font-mono text-white/40 mt-0.5 flex items-center justify-between gap-2">
                              <span className="truncate">{entry.detail}</span>
                              <span className="shrink-0">
                                {formatDistanceToNow(entry.timestamp, { addSuffix: true })}
                              </span>
                            </p>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'itinerary' && (
            <ItineraryTab trip={trip} items={itinerary} onNotify={notify} />
          )}
          {activeTab === 'bookings' && (
            <BookingsTab trip={trip} bookings={bookings} onNotify={notify} />
          )}
          {activeTab === 'packing' && (
            <PackingTab trip={trip} participants={participants} items={packing} onNotify={notify} />
          )}
          {activeTab === 'polls' && (
            <PollsTab
              trip={trip}
              polls={polls}
              participantCount={participants.length || trip.participantCount}
              onNotify={notify}
            />
          )}
          {activeTab === 'expenses' && (
            <ExpensesTab
              trip={trip}
              participants={participants}
              expenses={expenses}
              settlements={settlements}
              onNotify={notify}
            />
          )}
          {activeTab === 'tasks' && (
            <TasksTab trip={trip} participants={participants} tasks={tasks} onNotify={notify} />
          )}
          {activeTab === 'chat' && <ChatTab trip={trip} messages={messages} onNotify={notify} />}
          {activeTab === 'docs' && (
            <DocumentsTab trip={trip} documents={documents} onNotify={notify} />
          )}
        </motion.div>
      </main>

      <AnimatePresence>
        {isSettingsOpen && (
          <TripSettingsModal
            trip={trip}
            onClose={() => setIsSettingsOpen(false)}
            onNotify={notify}
          />
        )}
        {isExportOpen && (
          <ExportTripModal
            bundle={{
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
              aiSummary: summary,
            }}
            onClose={() => setIsExportOpen(false)}
            onNotify={notify}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
