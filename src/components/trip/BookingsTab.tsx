import React, { useMemo, useState } from 'react';
import {
  BedDouble,
  Car,
  Check,
  Compass,
  Copy,
  Loader2,
  MapPin,
  Pencil,
  Plane,
  Plus,
  Ticket,
  TrainFront,
  Trash2,
} from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { useAuth } from '../AuthContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { formatCurrency } from '../../lib/expenses';
import type { Booking, BookingType, Trip } from '../../types';
import { Modal } from '../Modal';
import type { ToastType } from '../Toast';
import { cn } from '../../lib/utils';

const BOOKING_TYPES: { value: BookingType; label: string; icon: typeof Plane }[] = [
  { value: 'flight', label: 'Flight', icon: Plane },
  { value: 'hotel', label: 'Hotel', icon: BedDouble },
  { value: 'train', label: 'Train', icon: TrainFront },
  { value: 'car', label: 'Car rental', icon: Car },
  { value: 'activity', label: 'Activity', icon: Compass },
];

const TYPE_META = Object.fromEntries(BOOKING_TYPES.map((t) => [t.value, t])) as Record<
  BookingType,
  { value: BookingType; label: string; icon: typeof Plane }
>;

function formatDateTimeDisplay(value?: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function BookingsTab({
  trip,
  bookings,
  onNotify,
}: {
  trip: Trip;
  bookings: Booking[];
  onNotify: (message: string, type?: ToastType) => void;
}) {
  const { user } = useAuth();
  const [filterType, setFilterType] = useState<'all' | BookingType>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<Booking | null>(null);
  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [form, setForm] = useState({
    type: 'flight' as BookingType,
    title: '',
    provider: '',
    confirmationCode: '',
    startDateTime: '',
    endDateTime: '',
    location: '',
    cost: '',
    notes: '',
  });

  const filteredBookings = useMemo(() => {
    const base = filterType === 'all' ? bookings : bookings.filter((b) => b.type === filterType);
    return [...base].sort((a, b) =>
      (a.startDateTime || '9999').localeCompare(b.startDateTime || '9999')
    );
  }, [bookings, filterType]);

  const totalCost = useMemo(
    () => bookings.reduce((sum, b) => sum + (Number(b.cost) || 0), 0),
    [bookings]
  );

  const openCreate = () => {
    setEditing(null);
    setForm({
      type: 'flight',
      title: '',
      provider: '',
      confirmationCode: '',
      startDateTime: '',
      endDateTime: '',
      location: '',
      cost: '',
      notes: '',
    });
    setIsModalOpen(true);
  };

  const openEdit = (booking: Booking) => {
    setEditing(booking);
    setForm({
      type: booking.type,
      title: booking.title,
      provider: booking.provider || '',
      confirmationCode: booking.confirmationCode || '',
      startDateTime: booking.startDateTime || '',
      endDateTime: booking.endDateTime || '',
      location: booking.location || '',
      cost: booking.cost != null ? String(booking.cost) : '',
      notes: booking.notes || '',
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!form.title.trim()) {
      onNotify('Enter a booking title', 'error');
      return;
    }

    const parsedCost = form.cost.trim() ? Number(form.cost) : null;
    if (parsedCost !== null && (!Number.isFinite(parsedCost) || parsedCost < 0)) {
      onNotify('Enter a valid non-negative cost', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        type: form.type,
        title: form.title.trim().slice(0, 160),
        provider: form.provider.trim().slice(0, 120) || null,
        confirmationCode: form.confirmationCode.trim().toUpperCase().slice(0, 60) || null,
        startDateTime: form.startDateTime.trim().slice(0, 40) || null,
        endDateTime: form.endDateTime.trim().slice(0, 40) || null,
        location: form.location.trim().slice(0, 200) || null,
        cost: parsedCost !== null ? Math.round(parsedCost * 100) / 100 : null,
        notes: form.notes.trim().slice(0, 500) || null,
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'trips', trip.id, 'bookings', editing.id), payload);
        onNotify('Booking updated', 'success');
      } else {
        await addDoc(collection(db, 'trips', trip.id, 'bookings'), {
          ...payload,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
        onNotify('Booking saved', 'success');
      }
      setIsModalOpen(false);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `trips/${trip.id}/bookings`);
      } catch {
        onNotify('Could not save booking', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (bookingId: string) => {
    try {
      await deleteDoc(doc(db, 'trips', trip.id, 'bookings', bookingId));
      onNotify('Booking removed', 'info');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `trips/${trip.id}/bookings/${bookingId}`);
      } catch {
        onNotify('Only the creator or trip admin can remove this booking', 'error');
      }
    }
  };

  const handleCopyCode = async (booking: Booking) => {
    if (!booking.confirmationCode) return;
    try {
      await navigator.clipboard.writeText(booking.confirmationCode);
      setCopiedId(booking.id);
      onNotify(`Copied ${booking.confirmationCode}`, 'success');
      setTimeout(() => {
        setCopiedId((prev) => (prev === booking.id ? null : prev));
      }, 2000);
    } catch {
      onNotify('Could not copy confirmation code', 'error');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-serif text-3xl italic tracking-tight">Bookings</h3>
          <p className="text-sm text-white/50 mt-1">
            Keep flights, stays, and confirmation codes ready in one place.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Add booking
        </button>
      </div>

      {bookings.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFilterType('all')}
              className={cn(
                'px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors whitespace-nowrap',
                filterType === 'all'
                  ? 'bg-brand/15 border-brand/60 text-white'
                  : 'border-white/10 text-white/55 hover:text-white hover:bg-white/[0.04]'
              )}
            >
              All ({bookings.length})
            </button>
            {BOOKING_TYPES.map((t) => {
              const count = bookings.filter((b) => b.type === t.value).length;
              if (count === 0) return null;
              return (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setFilterType(t.value)}
                  className={cn(
                    'px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors whitespace-nowrap',
                    filterType === t.value
                      ? 'bg-brand/15 border-brand/60 text-white'
                      : 'border-white/10 text-white/55 hover:text-white hover:bg-white/[0.04]'
                  )}
                >
                  {t.label} ({count})
                </button>
              );
            })}
          </div>
          {totalCost > 0 && (
            <p className="text-xs font-mono tabular-nums text-white/55">
              Logged reservations: <span className="text-white">{formatCurrency(totalCost)}</span>
            </p>
          )}
        </div>
      )}

      {bookings.length === 0 ? (
        <div className="glass-card py-16 px-6 text-center">
          <Ticket className="w-8 h-8 text-brand mx-auto mb-3 opacity-80" />
          <p className="text-sm text-white/60 mb-5">
            Store flight numbers, hotel check-ins, and confirmation codes for everyone on the trip.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add first booking
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredBookings.map((booking) => {
            const meta = TYPE_META[booking.type] || TYPE_META.activity;
            const Icon = meta.icon;
            const canDelete = trip.adminId === user?.uid || booking.createdBy === user?.uid;
            const startLabel = formatDateTimeDisplay(booking.startDateTime);
            const endLabel = formatDateTimeDisplay(booking.endDateTime);

            return (
              <div key={booking.id} className="glass-card p-6 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-9 h-9 rounded-xl bg-brand/10 border border-brand/25 flex items-center justify-center text-brand shrink-0">
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono uppercase tracking-wider text-brand">
                          {meta.label}
                          {booking.provider ? ` · ${booking.provider}` : ''}
                        </p>
                        <h4 className="text-base font-medium text-white truncate">
                          {booking.title}
                        </h4>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(booking)}
                        aria-label={`Edit ${booking.title}`}
                        className="p-1.5 text-white/35 hover:text-white transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDelete(booking.id)}
                          aria-label={`Delete ${booking.title}`}
                          className="p-1.5 text-white/35 hover:text-red-400 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {(startLabel || endLabel) && (
                    <p className="text-xs font-mono tabular-nums text-white/70">
                      {startLabel || 'TBD'}
                      {endLabel ? ` → ${endLabel}` : ''}
                    </p>
                  )}

                  {booking.location && (
                    <p className="text-xs text-white/55 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-white/35 shrink-0" />
                      <span className="truncate">{booking.location}</span>
                    </p>
                  )}

                  {booking.notes && (
                    <p className="text-xs text-white/50 leading-relaxed">{booking.notes}</p>
                  )}
                </div>

                <div className="pt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                  {booking.confirmationCode ? (
                    <button
                      type="button"
                      onClick={() => handleCopyCode(booking)}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/10 hover:border-brand/50 transition-colors"
                    >
                      <span className="text-[10px] font-mono uppercase tracking-wider text-white/40">
                        Conf
                      </span>
                      <span className="font-mono text-xs tracking-wider text-white">
                        {booking.confirmationCode}
                      </span>
                      {copiedId === booking.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-white/45" />
                      )}
                    </button>
                  ) : (
                    <span className="text-xs text-white/35 font-mono">No confirmation code</span>
                  )}

                  {booking.cost != null && booking.cost > 0 && (
                    <span className="font-mono tabular-nums text-sm text-white/90">
                      {formatCurrency(booking.cost)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isModalOpen && (
        <Modal
          title={editing ? 'Edit booking' : 'Add reservation'}
          onClose={() => setIsModalOpen(false)}
        >
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="bk-type" className="field-label">
                  Type
                </label>
                <select
                  id="bk-type"
                  className="field-input bg-[#121214]"
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value as BookingType })}
                >
                  {BOOKING_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="bk-code" className="field-label">
                  Confirmation code
                </label>
                <input
                  id="bk-code"
                  maxLength={60}
                  placeholder="e.g. ZX94KL"
                  className="field-input font-mono uppercase tracking-wider"
                  value={form.confirmationCode}
                  onChange={(e) => setForm({ ...form, confirmationCode: e.target.value })}
                />
              </div>
            </div>

            <div>
              <label htmlFor="bk-title" className="field-label">
                Title
              </label>
              <input
                id="bk-title"
                required
                autoFocus
                maxLength={160}
                placeholder="e.g. TP 204 EWR → LIS or AlmaLusa Baixa"
                className="field-input"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="bk-provider" className="field-label">
                  Provider (optional)
                </label>
                <input
                  id="bk-provider"
                  maxLength={120}
                  placeholder="e.g. TAP Air, Airbnb"
                  className="field-input"
                  value={form.provider}
                  onChange={(e) => setForm({ ...form, provider: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="bk-cost" className="field-label">
                  Total cost USD (optional)
                </label>
                <input
                  id="bk-cost"
                  type="number"
                  min={0}
                  max={1000000}
                  step="0.01"
                  placeholder="480.00"
                  className="field-input font-mono tabular-nums"
                  value={form.cost}
                  onChange={(e) => setForm({ ...form, cost: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="bk-start" className="field-label">
                  Start / check-in
                </label>
                <input
                  id="bk-start"
                  type="datetime-local"
                  className="field-input font-mono tabular-nums"
                  value={form.startDateTime}
                  onChange={(e) => setForm({ ...form, startDateTime: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="bk-end" className="field-label">
                  End / check-out
                </label>
                <input
                  id="bk-end"
                  type="datetime-local"
                  className="field-input font-mono tabular-nums"
                  value={form.endDateTime}
                  onChange={(e) => setForm({ ...form, endDateTime: e.target.value })}
                />
              </div>
            </div>

            <div>
              <label htmlFor="bk-loc" className="field-label">
                Location / terminal (optional)
              </label>
              <input
                id="bk-loc"
                maxLength={200}
                placeholder="e.g. Terminal B or Rua dos Fanqueiros 44"
                className="field-input"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </div>

            <div>
              <label htmlFor="bk-notes" className="field-label">
                Notes (optional)
              </label>
              <textarea
                id="bk-notes"
                rows={2}
                maxLength={500}
                placeholder="Baggage allowance, door code, or check-in instructions"
                className="field-input resize-none"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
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
                {editing ? 'Save changes' : 'Save booking'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
