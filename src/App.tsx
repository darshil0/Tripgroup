/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Calendar, ChevronRight, Compass, LogOut, MapPin, Plus, Share2, Users } from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { format, isValid, parseISO } from 'date-fns';
import { AuthProvider, useAuth } from './components/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CreateTripModal } from './components/CreateTripModal';
import { JoinTripView } from './components/JoinTripView';
import { TripDetail } from './components/TripDetail';
import { Toast, type ToastMessage } from './components/Toast';
import { db, handleFirestoreError, normalizeData, OperationType } from './lib/firebase';
import { getTripCountdown } from './lib/countdown';
import { formatCurrency } from './lib/expenses';
import type { Trip } from './types';

function usePathname() {
  const [pathname, setPathname] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (to: string) => {
    if (window.location.pathname !== to) {
      window.history.pushState({}, '', to);
      setPathname(to);
    }
  };

  return { pathname, navigate };
}

function LoadingScreen() {
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-[#050505] z-50">
      <motion.div
        animate={{ opacity: [0.5, 1, 0.5] }}
        transition={{ repeat: Infinity, duration: 1.6 }}
        className="text-brand flex flex-col items-center gap-3"
      >
        <Compass className="w-10 h-10" />
        <span className="font-serif italic text-2xl tracking-tight text-white">Tripgroup</span>
      </motion.div>
    </div>
  );
}

function Landing() {
  const { signIn, authError } = useAuth();
  return (
    <div className="min-h-screen flex flex-col items-center justify-center relative overflow-hidden px-6 border-grid">
      <div className="absolute inset-0 atmosphere opacity-60" />

      <motion.div
        initial={{ y: 16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="text-center max-w-3xl z-10"
      >
        <p className="font-mono text-xs tracking-[0.2em] uppercase text-white/45 mb-6">
          Collaborative group travel
        </p>

        <h1 className="font-serif text-[14vw] sm:text-8xl md:text-9xl leading-[0.9] tracking-tight mb-6">
          Trip<span className="italic text-brand">group</span>
        </h1>

        <p className="text-white/60 text-base md:text-lg font-light mb-10 max-w-xl mx-auto leading-relaxed">
          Plan itineraries, vote on dates, split expenses, share documents, and keep every traveler
          aligned in one calm workspace.
        </p>

        {authError && (
          <p className="text-sm text-red-300 mb-5" role="alert">
            {authError}
          </p>
        )}

        <button
          onClick={() => signIn().catch(() => {})}
          className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full bg-white text-black text-sm font-medium hover:bg-brand hover:text-white transition-colors"
        >
          Sign in with Google
          <ChevronRight className="w-4 h-4" />
        </button>
      </motion.div>
    </div>
  );
}

function Dashboard({
  initialTripId,
  onSelectTrip,
}: {
  initialTripId: string | null;
  onSelectTrip: (tripId: string | null) => void;
}) {
  const { user, authReady, logout } = useAuth();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [tripsError, setTripsError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    if (!authReady || !user?.uid) return;

    setTripsError(null);
    const q = query(
      collection(db, 'trips'),
      where('participantIds', 'array-contains', user.uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const fetched = snapshot.docs.map((d) => normalizeData<Trip>({ id: d.id, ...d.data() }));
        setTrips(fetched);
        setTripsError(null);
        setLoadingTrips(false);
      },
      (error) => {
        setLoadingTrips(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'trips');
        } catch {
          setTripsError('We could not load your trips right now. Please refresh or try again.');
        }
      }
    );

    return () => unsubscribe();
  }, [authReady, user?.uid]);

  const selectedTrip = initialTripId ? trips.find((t) => t.id === initialTripId) || null : null;

  const copyInviteLink = async (trip: Trip) => {
    if (!trip.inviteCode) {
      setToast({ message: 'Open trip settings to create an invite link', type: 'error' });
      return;
    }
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/join/${trip.inviteCode}`);
      setToast({ message: 'Invite link copied', type: 'success' });
    } catch {
      setToast({ message: 'Could not copy link', type: 'error' });
    }
  };

  if (initialTripId && loadingTrips && !tripsError) {
    return <LoadingScreen />;
  }

  if (selectedTrip) {
    return <TripDetail trip={selectedTrip} onBack={() => onSelectTrip(null)} />;
  }

  if (initialTripId && !loadingTrips && !tripsError && !selectedTrip) {
    return (
      <div className="min-h-screen bg-[#050505] border-grid flex items-center justify-center px-6">
        <div className="glass-card max-w-md w-full p-8 text-center space-y-4">
          <Compass className="w-8 h-8 text-brand mx-auto" />
          <h1 className="font-serif text-3xl italic">Trip unavailable</h1>
          <p className="text-sm text-white/55">
            This trip does not exist or you are not currently a member of it.
          </p>
          <button
            onClick={() => onSelectTrip(null)}
            className="inline-flex items-center justify-center px-6 py-2.5 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors"
          >
            Back to dashboard
          </button>
        </div>
      </div>
    );
  }

  const firstName = user?.displayName?.split(' ')[0] || 'Traveler';

  return (
    <div className="min-h-screen bg-[#050505] border-grid">
      <AnimatePresence>
        {toast && (
          <Toast message={toast.message} type={toast.type} onClear={() => setToast(null)} />
        )}
      </AnimatePresence>

      {/* Top Bar */}
      <header className="border-b border-white/[0.08]">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <span className="font-serif italic text-2xl text-white whitespace-nowrap shrink-0">
            Tripgroup
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setIsCreating(true)}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              New trip
            </button>
            <button
              onClick={() => logout()}
              aria-label="Sign out"
              className="w-9 h-9 rounded-full border border-white/15 flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.06] transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-12">
        <div className="mb-12">
          <p className="text-xs font-mono text-white/45 mb-2">Your trips</p>
          <h1 className="editorial-title text-4xl sm:text-5xl md:text-6xl">
            Welcome back, {firstName}
          </h1>
        </div>

        {tripsError ? (
          <div className="glass-card py-16 px-6 text-center space-y-4">
            <p className="font-serif text-2xl italic text-white">Unable to sync trips</p>
            <p className="text-sm text-red-200/90 max-w-md mx-auto">{tripsError}</p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center px-6 py-2.5 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors"
            >
              Reload
            </button>
          </div>
        ) : loadingTrips ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="glass-card p-7 h-56 animate-pulse bg-white/[0.03]" />
            ))}
          </div>
        ) : trips.length === 0 ? (
          <div className="glass-card py-24 px-6 text-center">
            <Compass className="w-10 h-10 text-brand mx-auto mb-5 animate-float" />
            <h2 className="font-serif text-3xl italic mb-2">No trips planned yet</h2>
            <p className="text-sm text-white/55 max-w-md mx-auto mb-8">
              Create your first trip to invite friends, build a shared itinerary, run polls, and
              split expenses.
            </p>
            <button
              onClick={() => setIsCreating(true)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Create your first trip
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {trips.map((trip, idx) => {
              const countdown = getTripCountdown(trip.startDate, trip.endDate);
              const dateLabel =
                trip.startDate && isValid(parseISO(trip.startDate))
                  ? format(parseISO(trip.startDate), 'MMM d, yyyy')
                  : 'Dates TBD';

              return (
                <motion.div
                  key={trip.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.04, duration: 0.25 }}
                  onClick={() => onSelectTrip(trip.id)}
                  className="glass-card p-7 flex flex-col gap-6 cursor-pointer hover:border-brand/50 group"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-xs font-mono text-brand capitalize">
                      {trip.status} · {countdown.label}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        copyInviteLink(trip);
                      }}
                      aria-label={`Copy invite link for ${trip.name}`}
                      className="p-1.5 text-white/35 hover:text-white transition-colors"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 min-w-0">
                    <h2 className="font-serif text-3xl italic text-white group-hover:text-brand transition-colors truncate">
                      {trip.name}
                    </h2>
                    <p className="flex items-center gap-1.5 text-sm text-white/55 mt-2">
                      <MapPin className="w-3.5 h-3.5 text-white/35 shrink-0" />
                      <span className="truncate">{trip.destination}</span>
                    </p>
                  </div>

                  <div className="pt-4 border-t border-white/[0.08] flex items-center justify-between gap-2 text-xs font-mono tabular-nums text-white/50">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      {dateLabel}
                    </span>
                    <span className="inline-flex items-center gap-1.5 shrink-0">
                      <Users className="w-3.5 h-3.5" />
                      {trip.participantCount}/{trip.groupSize} · {formatCurrency(trip.budget)} pp
                    </span>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </main>

      <AnimatePresence>
        {isCreating && (
          <CreateTripModal
            onClose={() => setIsCreating(false)}
            onCreated={(tripId) => {
              setToast({ message: 'Trip created', type: 'success' });
              onSelectTrip(tripId);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function AppRouter() {
  const { user, loading } = useAuth();
  const { pathname, navigate } = usePathname();

  if (loading) return <LoadingScreen />;

  const joinMatch = pathname.match(/^\/join\/([a-zA-Z0-9_-]+)$/);
  if (joinMatch) {
    return (
      <JoinTripView
        inviteCode={joinMatch[1]}
        onJoined={(tripId) => navigate(`/trips/${tripId}`)}
        onCancel={() => navigate('/')}
      />
    );
  }

  if (!user) return <Landing />;

  const tripMatch = pathname.match(/^\/trips\/([a-zA-Z0-9_-]+)$/);
  const activeTripId = tripMatch ? tripMatch[1] : null;

  return (
    <Dashboard
      initialTripId={activeTripId}
      onSelectTrip={(tripId) => navigate(tripId ? `/trips/${tripId}` : '/')}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <div className="selection:bg-brand selection:text-white">
          <AppRouter />
        </div>
      </AuthProvider>
    </ErrorBoundary>
  );
}
