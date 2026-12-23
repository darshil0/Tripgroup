import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Calendar, CheckCircle2, Compass, Loader2, MapPin, Users } from 'lucide-react';
import {
  arrayUnion,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { format, isValid, parseISO } from 'date-fns';
import { useAuth } from './AuthContext';
import { db, handleFirestoreError, normalizeData, OperationType } from '../lib/firebase';
import { ParticipantRole, ParticipantStatus, TripStatus, type TripInvite } from '../types';

export function JoinTripView({
  inviteCode,
  onJoined,
  onCancel,
}: {
  inviteCode: string;
  onJoined: (tripId: string) => void;
  onCancel: () => void;
}) {
  const { user, signIn, authError } = useAuth();
  const [invite, setInvite] = useState<TripInvite | null>(null);
  const [alreadyMember, setAlreadyMember] = useState(false);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    const loadInvite = async () => {
      setLoading(true);
      setError(null);
      setAlreadyMember(false);
      try {
        const snap = await getDoc(doc(db, 'invites', inviteCode));
        if (cancelled) return;
        if (!snap.exists()) {
          setError('This invite link is invalid or has been removed.');
          setInvite(null);
        } else {
          const data = normalizeData<TripInvite>({ inviteCode: snap.id, ...snap.data() });
          setInvite(data);
          try {
            const tripSnap = await getDoc(doc(db, 'trips', data.tripId));
            if (!cancelled && tripSnap.exists()) {
              const tripData = tripSnap.data();
              const isMember =
                tripData?.adminId === user.uid ||
                (Array.isArray(tripData?.participantIds) &&
                  tripData.participantIds.includes(user.uid));
              if (isMember) {
                setAlreadyMember(true);
              }
            }
          } catch {
            // Expected for non-members because trip reads are participant-scoped
          }
        }
      } catch (err) {
        if (cancelled) return;
        console.error('Failed to load invite:', err);
        setError('Unable to load this invite link right now.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadInvite();
    return () => {
      cancelled = true;
    };
  }, [inviteCode, user]);

  const handleJoin = async () => {
    if (!user || !invite || joining) return;

    setJoining(true);
    setError(null);

    try {
      // Check if user is already a member before attempting batch join
      try {
        const existingTrip = await getDoc(doc(db, 'trips', invite.tripId));
        if (existingTrip.exists()) {
          const data = existingTrip.data();
          if (Array.isArray(data?.participantIds) && data.participantIds.includes(user.uid)) {
            onJoined(invite.tripId);
            return;
          }
        }
      } catch {
        // Expected for non-members because trip reads are participant-scoped
      }

      const displayName = (user.displayName || user.email?.split('@')[0] || 'Traveler').slice(
        0,
        100
      );

      const batch = writeBatch(db);
      const tripRef = doc(db, 'trips', invite.tripId);
      const participantRef = doc(db, 'trips', invite.tripId, 'participants', user.uid);
      const inviteRef = doc(db, 'invites', inviteCode);

      batch.update(tripRef, {
        participantIds: arrayUnion(user.uid),
        participantCount: increment(1),
        lastJoinInviteCode: inviteCode,
        updatedAt: serverTimestamp(),
      });

      batch.set(participantRef, {
        userId: user.uid,
        displayName,
        photoURL: user.photoURL ? user.photoURL.slice(0, 500) : null,
        role: ParticipantRole.MEMBER,
        status: ParticipantStatus.JOINED,
        paid: false,
        amountPaid: 0,
        joinedAt: serverTimestamp(),
      });

      batch.update(inviteRef, {
        participantCount: increment(1),
      });

      await batch.commit();
      onJoined(invite.tripId);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `invites/${inviteCode}`);
      } catch {
        setError(
          'Could not join this trip. The invite may have been revoked, locked, or reached capacity.'
        );
      }
    } finally {
      setJoining(false);
    }
  };

  const formattedDate =
    invite?.startDate && isValid(parseISO(invite.startDate))
      ? format(parseISO(invite.startDate), 'MMM d, yyyy')
      : 'Dates TBD';

  const canJoin =
    invite &&
    invite.active &&
    invite.status === TripStatus.PLANNING &&
    invite.participantCount < invite.groupSize;

  return (
    <div className="min-h-screen bg-[#050505] border-grid flex flex-col items-center justify-center px-6 py-12 relative overflow-hidden">
      <div className="absolute inset-0 atmosphere opacity-50" />

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md glass-card p-8 relative z-10 bg-[#0b0b0c]/90"
      >
        <div className="flex items-center gap-2 text-brand mb-6">
          <Compass className="w-5 h-5" />
          <span className="font-serif italic text-xl text-white">Tripgroup</span>
        </div>

        {!user ? (
          <div className="space-y-5">
            <h1 className="font-serif text-3xl italic tracking-tight">You&apos;re invited</h1>
            <p className="text-sm text-white/60 leading-relaxed">
              Sign in with Google to view the trip details and join your group.
            </p>
            {authError && (
              <p className="text-sm text-red-300" role="alert">
                {authError}
              </p>
            )}
            <button
              onClick={() => signIn().catch(() => {})}
              className="w-full py-3 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors"
            >
              Sign in with Google
            </button>
          </div>
        ) : loading ? (
          <div className="py-12 flex flex-col items-center gap-3 text-white/50">
            <Loader2 className="w-6 h-6 animate-spin text-brand" />
            <span className="text-sm">Loading invite...</span>
          </div>
        ) : error && !invite ? (
          <div className="space-y-5">
            <h1 className="font-serif text-3xl italic tracking-tight">Invite unavailable</h1>
            <p className="text-sm text-red-200/90 leading-relaxed">{error}</p>
            <button
              onClick={onCancel}
              className="inline-flex items-center gap-2 text-sm text-white/70 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to dashboard
            </button>
          </div>
        ) : invite ? (
          <div className="space-y-6">
            <div>
              <p className="text-xs font-mono text-brand mb-2">Trip invitation</p>
              <h1 className="font-serif text-3xl md:text-4xl italic tracking-tight text-white">
                {invite.tripName}
              </h1>
            </div>

            <div className="space-y-2.5 text-sm text-white/65 border-y border-white/[0.08] py-4">
              <div className="flex items-center gap-2.5">
                <MapPin className="w-4 h-4 text-brand shrink-0" />
                <span>{invite.destination}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Calendar className="w-4 h-4 text-brand shrink-0" />
                <span>{formattedDate}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Users className="w-4 h-4 text-brand shrink-0" />
                <span className="font-mono tabular-nums">
                  {invite.participantCount} / {invite.groupSize} travelers · ${invite.budget} pp
                  est.
                </span>
              </div>
            </div>

            {error && (
              <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
                {error}
              </div>
            )}

            {alreadyMember ? (
              <p className="text-sm text-emerald-300">You&apos;re already a member of this trip.</p>
            ) : !invite.active ? (
              <p className="text-sm text-amber-300">
                This invite link has been reset by the organizer. Ask them for the latest link.
              </p>
            ) : invite.status !== TripStatus.PLANNING ? (
              <p className="text-sm text-white/60">
                This trip is no longer accepting new travelers ({invite.status}).
              </p>
            ) : invite.participantCount >= invite.groupSize ? (
              <p className="text-sm text-white/60">This trip has reached its group size limit.</p>
            ) : null}

            <div className="flex flex-col gap-3">
              {alreadyMember ? (
                <button
                  onClick={() => onJoined(invite.tripId)}
                  className="w-full py-3 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Open trip
                </button>
              ) : (
                <button
                  onClick={handleJoin}
                  disabled={!canJoin || joining}
                  className="w-full py-3 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
                >
                  {joining ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Joining trip...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Join trip
                    </>
                  )}
                </button>
              )}
              <button
                onClick={onCancel}
                className="w-full py-2.5 text-sm text-white/50 hover:text-white transition-colors"
              >
                Return to dashboard
              </button>
            </div>
          </div>
        ) : null}
      </motion.div>
    </div>
  );
}
