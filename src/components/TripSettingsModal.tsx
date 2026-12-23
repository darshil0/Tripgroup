import React, { useState } from 'react';
import { Copy, Loader2, RefreshCw } from 'lucide-react';
import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { generateInviteCode } from '../lib/security';
import { APP_CONFIG } from '../constants';
import { TripStatus, type Trip } from '../types';
import { Modal } from './Modal';
import type { ToastType } from './Toast';

export function TripSettingsModal({
  trip,
  onClose,
  onNotify,
}: {
  trip: Trip;
  onClose: () => void;
  onNotify: (message: string, type?: ToastType) => void;
}) {
  const [name, setName] = useState(trip.name);
  const [destination, setDestination] = useState(trip.destination);
  const [startDate, setStartDate] = useState(trip.startDate || '');
  const [endDate, setEndDate] = useState(trip.endDate || '');
  const [budget, setBudget] = useState(trip.budget);
  const [groupSize, setGroupSize] = useState(trip.groupSize);
  const [status, setStatus] = useState<TripStatus>(trip.status);
  const [saving, setSaving] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isCancelled = trip.status === TripStatus.CANCELLED;
  const inviteUrl = `${window.location.origin}/join/${trip.inviteCode}`;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCancelled) return;
    if (!name.trim() || !destination.trim()) {
      setError('Trip name and destination are required.');
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setError('End date must be on or after the start date.');
      return;
    }
    if (groupSize < Math.max(APP_CONFIG.MIN_GROUP_SIZE, trip.participantCount)) {
      setError(`Group size cannot be smaller than current members (${trip.participantCount}).`);
      return;
    }
    if (groupSize > APP_CONFIG.MAX_GROUP_SIZE) {
      setError(`Group size cannot exceed ${APP_CONFIG.MAX_GROUP_SIZE}.`);
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const cleanName = name.trim().slice(0, 100);
      const cleanDest = destination.trim().slice(0, 200);
      const cleanBudget = Math.max(0, Math.round(Number(budget) || 0));
      const cleanSize = Number(groupSize);

      const batch = writeBatch(db);
      batch.update(doc(db, 'trips', trip.id), {
        name: cleanName,
        destination: cleanDest,
        startDate: startDate || null,
        endDate: endDate || null,
        budget: cleanBudget,
        groupSize: cleanSize,
        status,
        updatedAt: serverTimestamp(),
      });

      if (trip.inviteCode) {
        const inviteRef = doc(db, 'invites', trip.inviteCode);
        const existingInvite = await getDoc(inviteRef);
        const inviteMetadata = {
          tripName: cleanName,
          destination: cleanDest,
          startDate: startDate || null,
          endDate: endDate || null,
          budget: cleanBudget,
          groupSize: cleanSize,
          status,
          active: status === TripStatus.PLANNING,
        };
        if (existingInvite.exists()) {
          batch.update(inviteRef, inviteMetadata);
        } else {
          batch.set(inviteRef, {
            tripId: trip.id,
            ...inviteMetadata,
            participantCount: trip.participantCount,
            createdBy: trip.adminId,
            createdAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
      onNotify('Trip details updated', 'success');
      onClose();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `trips/${trip.id}`);
      } catch {
        setError('Could not update trip settings right now.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRotateInvite = async () => {
    if (isCancelled) return;
    setRotating(true);
    setError(null);
    try {
      const nextCode = generateInviteCode(20);
      const batch = writeBatch(db);

      batch.update(doc(db, 'trips', trip.id), {
        inviteCode: nextCode,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'invites', nextCode), {
        tripId: trip.id,
        tripName: name.trim().slice(0, 100) || trip.name,
        destination: destination.trim().slice(0, 200) || trip.destination,
        startDate: startDate || null,
        endDate: endDate || null,
        budget: Math.max(0, Math.round(Number(budget) || 0)),
        groupSize: Number(groupSize),
        participantCount: trip.participantCount,
        status,
        active: status === TripStatus.PLANNING,
        createdBy: trip.adminId,
        createdAt: serverTimestamp(),
      });

      if (trip.inviteCode) {
        const oldInviteRef = doc(db, 'invites', trip.inviteCode);
        const oldInviteSnap = await getDoc(oldInviteRef);
        if (oldInviteSnap.exists()) {
          batch.update(oldInviteRef, { active: false });
        }
      }

      await batch.commit();
      onNotify('New invite link generated', 'success');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `trips/${trip.id}`);
      } catch {
        setError('Could not rotate the invite link.');
      }
    } finally {
      setRotating(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      onNotify('Invite link copied', 'success');
    } catch {
      onNotify('Could not copy link', 'error');
    }
  };

  return (
    <Modal
      title="Trip settings"
      subtitle="Update schedule, budget, status, or reset the invite link."
      onClose={onClose}
      maxWidthClassName="max-w-xl"
    >
      <form onSubmit={handleSave} className="space-y-5">
        {isCancelled && (
          <div className="px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-sm text-amber-200">
            Cancelled trips are read-only and cannot be modified.
          </div>
        )}

        {error && (
          <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="edit-name" className="field-label">
              Trip name
            </label>
            <input
              id="edit-name"
              maxLength={100}
              className="field-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="edit-destination" className="field-label">
              Destination
            </label>
            <input
              id="edit-destination"
              maxLength={200}
              className="field-input"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="edit-start" className="field-label">
              Start date
            </label>
            <input
              id="edit-start"
              type="date"
              className="field-input font-mono tabular-nums"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="edit-end" className="field-label">
              End date
            </label>
            <input
              id="edit-end"
              type="date"
              className="field-input font-mono tabular-nums"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="edit-budget" className="field-label">
              Budget / person ($)
            </label>
            <input
              id="edit-budget"
              type="number"
              min={0}
              max={1000000}
              className="field-input font-mono tabular-nums"
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
            />
          </div>
          <div>
            <label htmlFor="edit-size" className="field-label">
              Group limit
            </label>
            <input
              id="edit-size"
              type="number"
              min={trip.participantCount}
              max={APP_CONFIG.MAX_GROUP_SIZE}
              className="field-input font-mono tabular-nums"
              value={groupSize}
              onChange={(e) => setGroupSize(Number(e.target.value))}
            />
          </div>
          <div>
            <label htmlFor="edit-status" className="field-label">
              Status
            </label>
            <select
              id="edit-status"
              className="field-input bg-[#121214]"
              value={status}
              onChange={(e) => setStatus(e.target.value as TripStatus)}
            >
              <option value={TripStatus.PLANNING}>Planning</option>
              <option value={TripStatus.CONFIRMED}>Confirmed</option>
              <option value={TripStatus.COMPLETED}>Completed</option>
              <option value={TripStatus.CANCELLED}>Cancelled</option>
            </select>
          </div>
        </div>

        <div className="pt-4 border-t border-white/[0.08] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-white/60">Invite link</span>
            <button
              type="button"
              onClick={handleRotateInvite}
              disabled={rotating || isCancelled}
              className="inline-flex items-center gap-1.5 text-xs text-white/60 hover:text-brand transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${rotating ? 'animate-spin' : ''}`} />
              Reset link
            </button>
          </div>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={inviteUrl}
              className="field-input font-mono text-xs text-white/70 flex-1"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="px-4 py-2.5 rounded-xl border border-white/15 text-sm text-white hover:bg-white/[0.06] transition-colors inline-flex items-center gap-1.5 shrink-0"
            >
              <Copy className="w-4 h-4" />
              Copy
            </button>
          </div>
          <p className="text-xs text-white/40">
            Resetting immediately invalidates the old link for new travelers.
          </p>
        </div>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/[0.08]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-white/60 hover:text-white transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || isCancelled}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors disabled:opacity-50"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Save changes
          </button>
        </div>
      </form>
    </Modal>
  );
}
