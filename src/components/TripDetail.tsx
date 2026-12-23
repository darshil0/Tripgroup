import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { format, isValid, parseISO } from 'date-fns';
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  CalendarDays,
  FileText,
  ListChecks,
  MessageSquare,
  Receipt,
  Settings,
  Share2,
  Shield,
  TrendingUp,
  Users,
} from 'lucide-react';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useAuth } from './AuthContext';
import { db, handleFirestoreError, normalizeData, OperationType } from '../lib/firebase';
import { getTripCountdown } from '../lib/countdown';
import { calculateMemberBalances, formatCurrency } from '../lib/expenses';
import { getInitials } from '../lib/security';
import { cn } from '../lib/utils';
import { APP_CONFIG } from '../constants';
import type {
  Expense,
  ItineraryItem,
  Message,
  Participant,
  Poll,
  Settlement,
  Task,
  Trip,
  TripDocument,
} from '../types';
import { TripSettingsModal } from './TripSettingsModal';
import { ItineraryTab } from './trip/ItineraryTab';
import { PollsTab } from './trip/PollsTab';
import { ExpensesTab } from './trip/ExpensesTab';
import { TasksTab } from './trip/TasksTab';
import { ChatTab } from './trip/ChatTab';
import { DocumentsTab } from './trip/DocumentsTab';
import { Toast, type ToastMessage, type ToastType } from './Toast';

type TabId = 'overview' | 'itinerary' | 'polls' | 'expenses' | 'tasks' | 'chat' | 'docs';

const TABS: { id: TabId; label: string; icon: typeof TrendingUp }[] = [
  { id: 'overview', label: 'Overview', icon: TrendingUp },
  { id: 'itinerary', label: 'Itinerary', icon: CalendarDays },
  { id: 'polls', label: 'Polls', icon: BarChart3 },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'tasks', label: 'Tasks', icon: ListChecks },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'docs', label: 'Docs', icon: FileText },
];

export function TripDetail({ trip: initialTrip, onBack }: { trip: Trip; onBack: () => void }) {
  const { user, authReady } = useAuth();
  const [trip, setTrip] = useState<Trip>(initialTrip);
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [participants, setParticipants] = useState<Participant[]>([]);
  const [itinerary, setItinerary] = useState<ItineraryItem[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [documents, setDocuments] = useState<TripDocument[]>([]);
  const [listenerError, setListenerError] = useState<string | null>(null);

  const notify = (message: string, type: ToastType = 'info') => {
    setToast({ message, type });
  };

  useEffect(() => {
    setTrip(initialTrip);
    setListenerError(null);
  }, [initialTrip.id]);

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
      unsubPolls();
      unsubExpenses();
      unsubSettlements();
      unsubTasks();
      unsubMessages();
      unsubDocs();
    };
  }, [authReady, user?.uid, initialTrip.id]);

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

  const completedTasks = tasks.filter((t) => t.completed).length;
  const openPolls = polls.filter((p) => !p.closed).length;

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

            <div className="flex items-center gap-2.5 shrink-0">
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
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'inline-flex items-center gap-2 px-4 py-3.5 border-b-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0',
                  active
                    ? 'border-brand text-white'
                    : 'border-transparent text-white/50 hover:text-white/85'
                )}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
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
                  onClick={() => setActiveTab('expenses')}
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
                  onClick={() => setActiveTab('itinerary')}
                  className="glass-card p-5 text-left hover:border-brand/50 transition-colors"
                >
                  <p className="text-xs text-white/50 mb-1">Itinerary stops</p>
                  <p className="text-2xl font-mono tabular-nums text-white">{itinerary.length}</p>
                  <p className="text-xs text-white/40 mt-1">
                    {new Set(itinerary.map((i) => i.dayNumber)).size} scheduled days
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('tasks')}
                  className="glass-card p-5 text-left hover:border-brand/50 transition-colors"
                >
                  <p className="text-xs text-white/50 mb-1">Tasks completed</p>
                  <p className="text-2xl font-mono tabular-nums text-white">
                    {completedTasks}/{tasks.length}
                  </p>
                  <p className="text-xs text-white/40 mt-1">Shared checklist</p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('polls')}
                  className="glass-card p-5 text-left hover:border-brand/50 transition-colors"
                >
                  <p className="text-xs text-white/50 mb-1">Open polls</p>
                  <p className="text-2xl font-mono tabular-nums text-white">{openPolls}</p>
                  <p className="text-xs text-white/40 mt-1">{polls.length} total votes</p>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 space-y-6">
                  {/* Upcoming Itinerary Preview */}
                  <div className="glass-card p-6">
                    <div className="flex items-baseline justify-between gap-4 mb-5">
                      <h2 className="font-serif text-2xl italic">Up next</h2>
                      <button
                        onClick={() => setActiveTab('itinerary')}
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
                      onClick={() => setActiveTab('expenses')}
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

                {/* Members Roster */}
                <div className="glass-card p-6 h-fit">
                  <div className="flex items-baseline justify-between gap-3 mb-5">
                    <h2 className="font-serif text-2xl italic">Travelers</h2>
                    <span className="text-xs font-mono tabular-nums text-white/45">
                      {participants.length} / {trip.groupSize}
                    </span>
                  </div>
                  <div className="divide-y divide-white/[0.06]">
                    {participants.map((p) => (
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
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={copyInviteLink}
                    className="w-full mt-5 py-2.5 rounded-xl border border-white/15 text-xs font-medium text-white hover:bg-white/[0.06] transition-colors"
                  >
                    Copy invite link
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'itinerary' && (
            <ItineraryTab trip={trip} items={itinerary} onNotify={notify} />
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
      </AnimatePresence>
    </div>
  );
}
