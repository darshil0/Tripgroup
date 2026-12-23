import React, { useMemo, useState } from 'react';
import { addDays, format, isValid, parseISO } from 'date-fns';
import {
  CalendarPlus,
  Download,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '../AuthContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { downloadTripIcs } from '../../lib/calendar';
import { formatCurrency } from '../../lib/expenses';
import { getSuggestedItinerary, type SuggestedItineraryItem } from '../../services/geminiService';
import type { ItineraryCategory, ItineraryItem, Trip } from '../../types';
import { Modal } from '../Modal';
import type { ToastType } from '../Toast';

const CATEGORIES: { value: ItineraryCategory; label: string }[] = [
  { value: 'activity', label: 'Activity' },
  { value: 'food', label: 'Food & Drink' },
  { value: 'transport', label: 'Transport' },
  { value: 'lodging', label: 'Lodging' },
];

export function ItineraryTab({
  trip,
  items,
  onNotify,
}: {
  trip: Trip;
  items: ItineraryItem[];
  onNotify: (message: string, type?: ToastType) => void;
}) {
  const { user } = useAuth();
  const [editingItem, setEditingItem] = useState<ItineraryItem | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isAIOpen, setIsAIOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    dayNumber: 1,
    time: '10:00',
    title: '',
    location: '',
    category: 'activity' as ItineraryCategory,
    notes: '',
    costEstimate: '',
  });

  const [aiStyle, setAiStyle] = useState('relaxed sightseeing, local food, and scenic walks');
  const [aiDays, setAiDays] = useState(3);
  const [aiStartDay, setAiStartDay] = useState(1);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiDrafts, setAiDrafts] = useState<SuggestedItineraryItem[]>([]);

  const groupedByDay = useMemo(() => {
    const map = new Map<number, ItineraryItem[]>();
    for (const item of items) {
      const list = map.get(item.dayNumber) || [];
      list.push(item);
      map.set(item.dayNumber, list);
    }
    const sorted = Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
    return sorted.map(([day, list]) => ({
      day,
      items: list.sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99')),
    }));
  }, [items]);

  const parsedStartDate =
    trip.startDate && isValid(parseISO(trip.startDate)) ? parseISO(trip.startDate) : null;

  const openCreate = (day = 1) => {
    setEditingItem(null);
    setForm({
      dayNumber: day,
      time: '10:00',
      title: '',
      location: '',
      category: 'activity',
      notes: '',
      costEstimate: '',
    });
    setIsFormOpen(true);
  };

  const openEdit = (item: ItineraryItem) => {
    setEditingItem(item);
    setForm({
      dayNumber: item.dayNumber,
      time: item.time || '',
      title: item.title,
      location: item.location || '',
      category: item.category,
      notes: item.notes || '',
      costEstimate: item.costEstimate != null ? String(item.costEstimate) : '',
    });
    setIsFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !form.title.trim()) return;

    const costNum = form.costEstimate.trim() ? Number(form.costEstimate) : null;
    if (costNum !== null && (!Number.isFinite(costNum) || costNum < 0 || costNum > 1000000)) {
      onNotify('Enter a valid cost estimate', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        dayNumber: Math.min(60, Math.max(1, Math.round(Number(form.dayNumber) || 1))),
        time: form.time.trim().slice(0, 20) || null,
        title: form.title.trim().slice(0, 120),
        location: form.location.trim().slice(0, 160) || null,
        category: form.category,
        notes: form.notes.trim().slice(0, 600) || null,
        costEstimate: costNum,
        updatedAt: serverTimestamp(),
      };

      if (editingItem) {
        await updateDoc(doc(db, 'trips', trip.id, 'itinerary', editingItem.id), payload);
        onNotify('Activity updated', 'success');
      } else {
        await addDoc(collection(db, 'trips', trip.id, 'itinerary'), {
          ...payload,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
        onNotify('Activity added', 'success');
      }
      setIsFormOpen(false);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `trips/${trip.id}/itinerary`);
      } catch {
        onNotify('Could not save activity', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (itemId: string) => {
    try {
      await deleteDoc(doc(db, 'trips', trip.id, 'itinerary', itemId));
      onNotify('Activity removed', 'info');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `trips/${trip.id}/itinerary/${itemId}`);
      } catch {
        onNotify('Only the creator or trip admin can delete this item', 'error');
      }
    }
  };

  const handleGenerateAI = async () => {
    setAiLoading(true);
    setAiError(null);
    setAiDrafts([]);
    try {
      const suggested = await getSuggestedItinerary({
        destination: trip.destination,
        days: aiDays,
        groupSize: trip.groupSize,
        budgetPerPerson: trip.budget,
        style: aiStyle,
        startDay: aiStartDay,
      });
      if (suggested.length === 0) {
        setAiError('No itinerary ideas returned. Try adjusting the trip style.');
      } else {
        setAiDrafts(suggested);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate itinerary ideas.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveDraft = async (draft: SuggestedItineraryItem, index: number) => {
    if (!user) return;
    try {
      await addDoc(collection(db, 'trips', trip.id, 'itinerary'), {
        dayNumber: Math.min(60, Math.max(1, draft.dayNumber)),
        time: draft.time ? draft.time.slice(0, 20) : null,
        title: draft.title.slice(0, 120),
        location: draft.location ? draft.location.slice(0, 160) : null,
        category: draft.category,
        notes: draft.notes ? draft.notes.slice(0, 600) : null,
        costEstimate: draft.costEstimate > 0 ? draft.costEstimate : null,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setAiDrafts((prev) => prev.filter((_, i) => i !== index));
      onNotify(`Added "${draft.title}"`, 'success');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `trips/${trip.id}/itinerary`);
      } catch {
        onNotify('Could not add suggestion', 'error');
      }
    }
  };

  const handleSaveAllDrafts = async () => {
    if (!user || aiDrafts.length === 0) return;
    setSaving(true);
    try {
      const batch = writeBatch(db);
      for (const draft of aiDrafts) {
        const ref = doc(collection(db, 'trips', trip.id, 'itinerary'));
        batch.set(ref, {
          dayNumber: Math.min(60, Math.max(1, draft.dayNumber)),
          time: draft.time ? draft.time.slice(0, 20) : null,
          title: draft.title.slice(0, 120),
          location: draft.location ? draft.location.slice(0, 160) : null,
          category: draft.category,
          notes: draft.notes ? draft.notes.slice(0, 600) : null,
          costEstimate: draft.costEstimate > 0 ? draft.costEstimate : null,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setAiDrafts([]);
      setIsAIOpen(false);
      onNotify('All suggested stops added to itinerary', 'success');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `trips/${trip.id}/itinerary`);
      } catch {
        onNotify('Could not save suggested itinerary', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleExportCalendar = () => {
    const ok = downloadTripIcs(trip, items);
    if (ok) {
      onNotify('Calendar file (.ics) downloaded', 'success');
    } else {
      onNotify('Set a start date in Trip Settings to export', 'error');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-serif text-3xl italic tracking-tight">Day-by-day itinerary</h3>
          <p className="text-sm text-white/50 mt-1">
            {items.length} planned {items.length === 1 ? 'stop' : 'stops'}
            {groupedByDay.length > 0
              ? ` across ${groupedByDay.length} ${groupedByDay.length === 1 ? 'day' : 'days'}`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleExportCalendar}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-white/15 text-sm text-white/80 hover:text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Export .ics
          </button>
          <button
            onClick={() => {
              const nextStart =
                groupedByDay.length > 0 ? groupedByDay[groupedByDay.length - 1].day + 1 : 1;
              setAiStartDay(nextStart);
              setAiError(null);
              setIsAIOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-brand/40 text-sm text-brand hover:bg-brand/10 transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            AI Draft
          </button>
          <button
            onClick={() =>
              openCreate(groupedByDay.length > 0 ? groupedByDay[groupedByDay.length - 1].day : 1)
            }
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add stop
          </button>
        </div>
      </div>

      {groupedByDay.length === 0 ? (
        <div className="glass-card py-20 px-6 text-center">
          <CalendarPlus className="w-8 h-8 text-brand mx-auto mb-4 opacity-80" />
          <p className="font-serif text-2xl italic mb-2">No stops scheduled yet</p>
          <p className="text-sm text-white/50 max-w-md mx-auto mb-6">
            Add activities, dinners, and transit manually, or ask AI to draft a starter itinerary
            for {trip.destination}.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => {
                setAiStartDay(1);
                setAiError(null);
                setIsAIOpen(true);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-white/15 text-sm text-white hover:bg-white/[0.06] transition-colors"
            >
              <Sparkles className="w-4 h-4 text-brand" />
              Generate starter plan
            </button>
            <button
              onClick={() => openCreate(1)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add first stop
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {groupedByDay.map(({ day, items: dayItems }) => {
            const dayDate = parsedStartDate ? addDays(parsedStartDate, day - 1) : null;
            return (
              <section key={day} className="glass-card overflow-hidden">
                <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-white/[0.08]">
                  <div className="flex items-baseline gap-3">
                    <h4 className="font-serif text-2xl italic text-white">Day {day}</h4>
                    {dayDate && (
                      <span className="text-xs font-mono text-white/45 tabular-nums">
                        {format(dayDate, 'EEE, MMM d')}
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => openCreate(day)}
                    className="text-xs font-medium text-brand hover:underline whitespace-nowrap"
                  >
                    + Add to Day {day}
                  </button>
                </div>

                <div className="divide-y divide-white/[0.06]">
                  {dayItems.map((item) => {
                    const canDelete = trip.adminId === user?.uid || item.createdBy === user?.uid;
                    return (
                      <div
                        key={item.id}
                        className="px-6 py-4 flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-6 hover:bg-white/[0.02] transition-colors"
                      >
                        <div className="font-mono tabular-nums text-sm text-brand sm:w-16 shrink-0 pt-0.5">
                          {item.time || '--:--'}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                            <h5 className="text-base font-medium text-white">{item.title}</h5>
                            <span className="text-xs text-white/40">
                              · {item.category}
                              {item.costEstimate
                                ? ` · ~${formatCurrency(item.costEstimate)} pp`
                                : ''}
                            </span>
                          </div>
                          {item.location && (
                            <p className="flex items-center gap-1.5 text-xs text-white/55 mt-1">
                              <MapPin className="w-3.5 h-3.5 text-white/35 shrink-0" />
                              <span className="truncate">{item.location}</span>
                            </p>
                          )}
                          {item.notes && (
                            <p className="text-sm text-white/55 mt-1.5 leading-relaxed">
                              {item.notes}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => openEdit(item)}
                            aria-label={`Edit ${item.title}`}
                            className="p-2 text-white/40 hover:text-white transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {canDelete && (
                            <button
                              onClick={() => handleDelete(item.id)}
                              aria-label={`Delete ${item.title}`}
                              className="p-2 text-white/40 hover:text-red-400 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {isFormOpen && (
        <Modal
          title={editingItem ? 'Edit activity' : 'Add itinerary stop'}
          onClose={() => setIsFormOpen(false)}
        >
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="it-day" className="field-label">
                  Day
                </label>
                <input
                  id="it-day"
                  type="number"
                  min={1}
                  max={60}
                  className="field-input font-mono tabular-nums"
                  value={form.dayNumber}
                  onChange={(e) => setForm({ ...form, dayNumber: Number(e.target.value) })}
                />
              </div>
              <div>
                <label htmlFor="it-time" className="field-label">
                  Time
                </label>
                <input
                  id="it-time"
                  type="time"
                  className="field-input font-mono tabular-nums"
                  value={form.time}
                  onChange={(e) => setForm({ ...form, time: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="it-cat" className="field-label">
                  Category
                </label>
                <select
                  id="it-cat"
                  className="field-input bg-[#121214]"
                  value={form.category}
                  onChange={(e) =>
                    setForm({ ...form, category: e.target.value as ItineraryCategory })
                  }
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="it-title" className="field-label">
                Activity title
              </label>
              <input
                id="it-title"
                required
                autoFocus
                maxLength={120}
                placeholder="e.g. Morning market walk and coffee"
                className="field-input"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="it-loc" className="field-label">
                  Location (optional)
                </label>
                <input
                  id="it-loc"
                  maxLength={160}
                  placeholder="e.g. Alfama District"
                  className="field-input"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="it-cost" className="field-label">
                  Est. $ / person
                </label>
                <input
                  id="it-cost"
                  type="number"
                  min={0}
                  max={1000000}
                  placeholder="0"
                  className="field-input font-mono tabular-nums"
                  value={form.costEstimate}
                  onChange={(e) => setForm({ ...form, costEstimate: e.target.value })}
                />
              </div>
            </div>

            <div>
              <label htmlFor="it-notes" className="field-label">
                Notes (optional)
              </label>
              <textarea
                id="it-notes"
                maxLength={600}
                rows={3}
                placeholder="Booking references, meeting points, or tips..."
                className="field-input resize-none"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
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
                {editingItem ? 'Save changes' : 'Add stop'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {isAIOpen && (
        <Modal
          title="AI itinerary helper"
          subtitle={`Generate suggested stops for ${trip.destination} and pick what to keep.`}
          onClose={() => setIsAIOpen(false)}
          maxWidthClassName="max-w-2xl"
        >
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="ai-days" className="field-label">
                  Days
                </label>
                <input
                  id="ai-days"
                  type="number"
                  min={1}
                  max={7}
                  className="field-input font-mono tabular-nums"
                  value={aiDays}
                  onChange={(e) => setAiDays(Math.min(7, Math.max(1, Number(e.target.value) || 1)))}
                />
              </div>
              <div>
                <label htmlFor="ai-start" className="field-label">
                  Starting day #
                </label>
                <input
                  id="ai-start"
                  type="number"
                  min={1}
                  max={30}
                  className="field-input font-mono tabular-nums"
                  value={aiStartDay}
                  onChange={(e) =>
                    setAiStartDay(Math.min(30, Math.max(1, Number(e.target.value) || 1)))
                  }
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="ai-style" className="field-label">
                  Travel style
                </label>
                <input
                  id="ai-style"
                  maxLength={200}
                  className="field-input"
                  value={aiStyle}
                  onChange={(e) => setAiStyle(e.target.value)}
                />
              </div>
            </div>

            {aiError && (
              <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
                {aiError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleGenerateAI}
                disabled={aiLoading}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors disabled:opacity-50"
              >
                {aiLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                {aiLoading ? 'Generating plan...' : 'Generate ideas'}
              </button>

              {aiDrafts.length > 0 && (
                <button
                  type="button"
                  onClick={handleSaveAllDrafts}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-white/15 text-sm text-white hover:bg-white/[0.06] transition-colors disabled:opacity-50"
                >
                  Save all ({aiDrafts.length})
                </button>
              )}
            </div>

            {aiDrafts.length > 0 && (
              <div className="divide-y divide-white/[0.08] border border-white/10 rounded-xl overflow-hidden">
                {aiDrafts.map((draft, idx) => (
                  <div
                    key={`${draft.dayNumber}-${draft.title}-${idx}`}
                    className="p-4 flex items-start justify-between gap-4 bg-white/[0.02]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-brand tabular-nums mb-1">
                        Day {draft.dayNumber} · {draft.time} · {draft.category}
                        {draft.costEstimate > 0
                          ? ` · ~${formatCurrency(draft.costEstimate)} pp`
                          : ''}
                      </p>
                      <h5 className="text-sm font-medium text-white">{draft.title}</h5>
                      {draft.location && (
                        <p className="text-xs text-white/45 mt-0.5">{draft.location}</p>
                      )}
                      {draft.notes && (
                        <p className="text-xs text-white/60 mt-1 leading-relaxed">{draft.notes}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSaveDraft(draft, idx)}
                      className="px-3.5 py-1.5 rounded-full border border-white/15 text-xs text-white hover:border-brand hover:text-brand transition-colors shrink-0 whitespace-nowrap"
                    >
                      + Add
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
