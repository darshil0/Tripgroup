import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Loader2, Sparkles } from 'lucide-react';
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { isValid, parseISO } from 'date-fns';
import { useAuth } from './AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { generateInviteCode } from '../lib/security';
import { APP_CONFIG } from '../constants';
import { ParticipantRole, ParticipantStatus, TripStatus } from '../types';
import { getTripRecommendations, type Recommendation } from '../services/geminiService';
import { Modal } from './Modal';

export function CreateTripModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated?: (tripId: string) => void;
}) {
  const { user } = useAuth();
  const [step, setStep] = useState<1 | 2>(1);
  const [error, setError] = useState<string | null>(null);
  const [loadingAI, setLoadingAI] = useState(false);
  const [creating, setCreating] = useState(false);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [formData, setFormData] = useState({
    name: '',
    destination: '',
    preferences: '',
    startDate: '',
    endDate: '',
    budget: 800,
    groupSize: 6,
  });

  const handleScanSuggestions = async () => {
    setLoadingAI(true);
    setError(null);
    try {
      const prefText = [formData.preferences, formData.destination].filter(Boolean).join('. ');
      const suggestions = await getTripRecommendations(
        formData.groupSize,
        formData.budget,
        prefText || 'relaxing group holiday with good food and sightseeing'
      );
      if (suggestions.length === 0) {
        setError('No suggestions returned right now. You can create your trip manually.');
      } else {
        setRecommendations(suggestions);
        setStep(2);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'AI suggestions are unavailable right now. You can create your trip manually.'
      );
    } finally {
      setLoadingAI(false);
    }
  };

  const handleCreate = async (chosen?: Recommendation) => {
    if (!user || creating) return;

    const destination = (chosen ? chosen.destination : formData.destination).trim().slice(0, 200);
    if (!destination) {
      setError('Please enter a destination or pick an AI suggestion.');
      return;
    }

    if (formData.startDate && !isValid(parseISO(formData.startDate))) {
      setError('Please enter a valid start date.');
      return;
    }

    if (formData.endDate && !isValid(parseISO(formData.endDate))) {
      setError('Please enter a valid end date.');
      return;
    }

    if (formData.startDate && formData.endDate && formData.endDate < formData.startDate) {
      setError('End date must be on or after the start date.');
      return;
    }

    if (
      formData.groupSize < APP_CONFIG.MIN_GROUP_SIZE ||
      formData.groupSize > APP_CONFIG.MAX_GROUP_SIZE
    ) {
      setError(
        `Group size must be between ${APP_CONFIG.MIN_GROUP_SIZE} and ${APP_CONFIG.MAX_GROUP_SIZE}.`
      );
      return;
    }

    setCreating(true);
    setError(null);

    try {
      const tripRef = doc(collection(db, 'trips'));
      const inviteCode = generateInviteCode(20);
      const tripName = (
        formData.name.trim() || (chosen ? chosen.destination : `${destination} Trip`)
      ).slice(0, 100);
      const rawBudget = chosen ? Number(chosen.estimatedCost) : Number(formData.budget);
      const budget = Math.max(
        0,
        Math.min(1000000, Math.round(Number.isFinite(rawBudget) ? rawBudget : 0))
      );
      const displayName = (user.displayName || user.email?.split('@')[0] || 'Organizer').slice(
        0,
        100
      );

      const batch = writeBatch(db);

      batch.set(tripRef, {
        name: tripName,
        destination,
        startDate: formData.startDate || null,
        endDate: formData.endDate || null,
        budget,
        groupSize: Number(formData.groupSize),
        participantCount: 1,
        participantIds: [user.uid],
        inviteCode,
        status: TripStatus.PLANNING,
        adminId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        paidAmount: 0,
        totalAmountDue: 0,
      });

      batch.set(doc(db, 'trips', tripRef.id, 'participants', user.uid), {
        userId: user.uid,
        displayName,
        photoURL: user.photoURL ? user.photoURL.slice(0, 500) : null,
        role: ParticipantRole.ADMIN,
        status: ParticipantStatus.JOINED,
        paid: false,
        amountPaid: 0,
        joinedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'invites', inviteCode), {
        tripId: tripRef.id,
        tripName,
        destination,
        startDate: formData.startDate || null,
        endDate: formData.endDate || null,
        budget,
        groupSize: Number(formData.groupSize),
        participantCount: 1,
        status: TripStatus.PLANNING,
        active: true,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      onCreated?.(tripRef.id);
      onClose();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'trips');
      } catch {
        setError('Could not save the trip right now. Please try again.');
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal
      title={step === 1 ? 'Create a trip' : 'Destination ideas'}
      subtitle={
        step === 1
          ? 'Set your dates, budget, and group size — or ask AI for destination ideas.'
          : 'Select an idea to create your trip, or go back to adjust your preferences.'
      }
      onClose={onClose}
      maxWidthClassName="max-w-2xl"
    >
      {error && (
        <div className="mb-5 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
          {error}
        </div>
      )}

      {step === 1 ? (
        <div className="space-y-5">
          <div>
            <label htmlFor="trip-name" className="field-label">
              Trip name
            </label>
            <input
              id="trip-name"
              autoFocus
              maxLength={100}
              placeholder="e.g. Summer in Lisbon"
              className="field-input"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="trip-destination" className="field-label">
                Destination
              </label>
              <input
                id="trip-destination"
                maxLength={200}
                placeholder="e.g. Lisbon, Portugal"
                className="field-input"
                value={formData.destination}
                onChange={(e) => setFormData({ ...formData, destination: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="trip-preferences" className="field-label">
                Preferences for AI (optional)
              </label>
              <input
                id="trip-preferences"
                maxLength={300}
                placeholder="e.g. coastal, great food, walkable"
                className="field-input"
                value={formData.preferences}
                onChange={(e) => setFormData({ ...formData, preferences: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="trip-start" className="field-label">
                Start date (optional)
              </label>
              <input
                id="trip-start"
                type="date"
                className="field-input font-mono tabular-nums"
                value={formData.startDate}
                onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="trip-end" className="field-label">
                End date (optional)
              </label>
              <input
                id="trip-end"
                type="date"
                className="field-input font-mono tabular-nums"
                value={formData.endDate}
                onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
            <div>
              <div className="flex justify-between items-baseline mb-2">
                <label htmlFor="trip-budget" className="text-xs font-medium text-white/60">
                  Target budget per person
                </label>
                <span className="text-base font-mono tabular-nums text-brand">
                  ${formData.budget}
                </span>
              </div>
              <input
                id="trip-budget"
                type="range"
                min={100}
                max={5000}
                step={50}
                className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-brand"
                value={formData.budget}
                onChange={(e) => setFormData({ ...formData, budget: Number(e.target.value) })}
              />
            </div>
            <div>
              <div className="flex justify-between items-baseline mb-2">
                <label htmlFor="trip-size" className="text-xs font-medium text-white/60">
                  Group size limit
                </label>
                <span className="text-base font-mono tabular-nums text-brand">
                  {formData.groupSize} {formData.groupSize === 1 ? 'person' : 'people'}
                </span>
              </div>
              <input
                id="trip-size"
                type="range"
                min={APP_CONFIG.MIN_GROUP_SIZE}
                max={APP_CONFIG.MAX_GROUP_SIZE}
                step={1}
                className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-brand"
                value={formData.groupSize}
                onChange={(e) => setFormData({ ...formData, groupSize: Number(e.target.value) })}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-white/60 hover:text-white transition-colors"
            >
              Cancel
            </button>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleScanSuggestions}
                disabled={loadingAI || creating}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-white/15 text-sm font-medium text-white hover:bg-white/[0.06] transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {loadingAI ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4 text-brand" />
                )}
                {loadingAI ? 'Finding ideas...' : 'Suggest destinations'}
              </button>
              <button
                type="button"
                onClick={() => handleCreate()}
                disabled={creating || loadingAI}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {creating && <Loader2 className="w-4 h-4 animate-spin" />}
                Create trip
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-3">
            {recommendations.map((rec, i) => (
              <motion.button
                key={`${rec.destination}-${i}`}
                type="button"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                disabled={creating}
                onClick={() => handleCreate(rec)}
                className="w-full text-left p-5 rounded-xl bg-white/[0.04] border border-white/10 hover:border-brand/60 hover:bg-white/[0.06] transition-colors disabled:opacity-50"
              >
                <div className="flex items-baseline justify-between gap-4 mb-1.5">
                  <h4 className="font-serif text-xl italic text-white">{rec.destination}</h4>
                  <span className="font-mono tabular-nums text-sm text-brand shrink-0">
                    ~${rec.estimatedCost} / person
                  </span>
                </div>
                <p className="text-sm text-white/60 leading-relaxed mb-3">{rec.description}</p>
                {rec.activities.length > 0 && (
                  <p className="text-xs text-white/45">{rec.activities.join(' · ')}</p>
                )}
              </motion.button>
            ))}
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 text-sm text-white/60 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to details
            </button>
            <button
              type="button"
              disabled={creating}
              onClick={() => handleCreate()}
              className="text-sm text-white/70 hover:text-white transition-colors"
            >
              Use my own destination
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
