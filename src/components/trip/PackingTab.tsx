import React, { useMemo, useState } from 'react';
import { Check, Luggage, Loader2, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { differenceInCalendarDays, isValid, parseISO } from 'date-fns';
import { useAuth } from '../AuthContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { getSuggestedPacking, type SuggestedPackingItem } from '../../services/geminiService';
import type { PackingCategory, PackingItem, Participant, Trip } from '../../types';
import { Modal } from '../Modal';
import type { ToastType } from '../Toast';
import { cn } from '../../lib/utils';

const CATEGORIES: { value: PackingCategory; label: string }[] = [
  { value: 'clothing', label: 'Clothing' },
  { value: 'toiletries', label: 'Toiletries' },
  { value: 'documents', label: 'Documents' },
  { value: 'electronics', label: 'Electronics' },
  { value: 'gear', label: 'Gear' },
  { value: 'other', label: 'Other' },
];

const CATEGORY_LABELS = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.label])) as Record<
  PackingCategory,
  string
>;

type FilterMode = 'all' | 'unpacked' | 'packed' | 'mine';

export function PackingTab({
  trip,
  participants,
  items,
  onNotify,
}: {
  trip: Trip;
  participants: Participant[];
  items: PackingItem[];
  onNotify: (message: string, type?: ToastType) => void;
}) {
  const { user } = useAuth();
  const [filter, setFilter] = useState<FilterMode>('all');
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [editing, setEditing] = useState<PackingItem | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    category: 'clothing' as PackingCategory,
    quantity: '1',
    assignedToId: '',
  });

  const defaultDays = useMemo(() => {
    if (trip.startDate && trip.endDate) {
      const s = parseISO(trip.startDate);
      const e = parseISO(trip.endDate);
      if (isValid(s) && isValid(e)) {
        const diff = differenceInCalendarDays(e, s) + 1;
        if (diff >= 1 && diff <= 30) return diff;
      }
    }
    return 5;
  }, [trip.startDate, trip.endDate]);

  const [aiForm, setAiForm] = useState({
    days: String(defaultDays),
    weather: 'mild, sunny afternoons and cool evenings',
    style: 'walking tours, dining out, and casual nights',
  });
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<SuggestedPackingItem[]>([]);
  const [savingBatch, setSavingBatch] = useState(false);

  const packedCount = items.filter((i) => i.packed).length;
  const progressPct = items.length > 0 ? Math.round((packedCount / items.length) * 100) : 0;

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (filter === 'packed') return item.packed;
      if (filter === 'unpacked') return !item.packed;
      if (filter === 'mine') return item.assignedToId === user?.uid;
      return true;
    });
  }, [items, filter, user?.uid]);

  const groupedItems = useMemo(() => {
    const map = new Map<PackingCategory, PackingItem[]>();
    for (const cat of CATEGORIES) {
      map.set(cat.value, []);
    }
    for (const item of filteredItems) {
      const bucket = map.get(item.category) ?? [];
      bucket.push(item);
      map.set(item.category, bucket);
    }
    return CATEGORIES.map((cat) => ({
      ...cat,
      items: (map.get(cat.value) ?? []).sort((a, b) => Number(a.packed) - Number(b.packed)),
    })).filter((g) => g.items.length > 0);
  }, [filteredItems]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', category: 'clothing', quantity: '1', assignedToId: '' });
    setIsItemModalOpen(true);
  };

  const openEdit = (item: PackingItem) => {
    setEditing(item);
    setForm({
      name: item.name,
      category: item.category,
      quantity: String(item.quantity || 1),
      assignedToId: item.assignedToId || '',
    });
    setIsItemModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const trimmed = form.name.trim();
    const qty = Math.min(99, Math.max(1, Math.round(Number(form.quantity) || 1)));
    if (!trimmed) {
      onNotify('Enter an item name', 'error');
      return;
    }

    const assignee = form.assignedToId
      ? participants.find((p) => p.userId === form.assignedToId)
      : undefined;

    setSaving(true);
    try {
      const payload = {
        name: trimmed.slice(0, 120),
        category: form.category,
        quantity: qty,
        assignedToId: assignee ? assignee.userId : null,
        assignedToName: assignee ? (assignee.displayName || 'Traveler').slice(0, 100) : null,
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'trips', trip.id, 'packing', editing.id), payload);
        onNotify('Packing item updated', 'success');
      } else {
        await addDoc(collection(db, 'trips', trip.id, 'packing'), {
          ...payload,
          packed: false,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
        onNotify('Added to packing list', 'success');
      }
      setIsItemModalOpen(false);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `trips/${trip.id}/packing`);
      } catch {
        onNotify('Could not save packing item', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePacked = async (item: PackingItem) => {
    try {
      await updateDoc(doc(db, 'trips', trip.id, 'packing', item.id), {
        packed: !item.packed,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `trips/${trip.id}/packing/${item.id}`);
      } catch {
        onNotify('Could not update packing item', 'error');
      }
    }
  };

  const handleDelete = async (itemId: string) => {
    try {
      await deleteDoc(doc(db, 'trips', trip.id, 'packing', itemId));
      onNotify('Item removed', 'info');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `trips/${trip.id}/packing/${itemId}`);
      } catch {
        onNotify('Only the creator or trip admin can remove this item', 'error');
      }
    }
  };

  const handleGenerateSuggestions = async (e: React.FormEvent) => {
    e.preventDefault();
    const days = Math.min(30, Math.max(1, Math.round(Number(aiForm.days) || defaultDays)));
    setAiLoading(true);
    try {
      const suggestions = await getSuggestedPacking({
        destination: trip.destination,
        days,
        weather: aiForm.weather.trim(),
        style: aiForm.style.trim(),
        existingItems: items.map((i) => i.name).slice(0, 30),
      });
      setAiSuggestions(suggestions);
      if (suggestions.length === 0) {
        onNotify('No suggestions returned. Try adjusting your trip notes.', 'info');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not generate packing list', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const handleAddSingleSuggestion = async (suggestion: SuggestedPackingItem) => {
    if (!user) return;
    try {
      await addDoc(collection(db, 'trips', trip.id, 'packing'), {
        name: suggestion.name.slice(0, 120),
        category: suggestion.category,
        quantity: Math.min(99, Math.max(1, Math.round(suggestion.quantity || 1))),
        packed: false,
        assignedToId: null,
        assignedToName: null,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setAiSuggestions((prev) => prev.filter((item) => item !== suggestion));
      onNotify(`Added "${suggestion.name}"`, 'success');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `trips/${trip.id}/packing`);
      } catch {
        onNotify('Could not add item', 'error');
      }
    }
  };

  const handleSaveAllSuggestions = async () => {
    if (!user || aiSuggestions.length === 0) return;
    setSavingBatch(true);
    try {
      const batch = writeBatch(db);
      const colRef = collection(db, 'trips', trip.id, 'packing');
      for (const suggestion of aiSuggestions) {
        const ref = doc(colRef);
        batch.set(ref, {
          name: suggestion.name.slice(0, 120),
          category: suggestion.category,
          quantity: Math.min(99, Math.max(1, Math.round(suggestion.quantity || 1))),
          packed: false,
          assignedToId: null,
          assignedToName: null,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      onNotify(`Added ${aiSuggestions.length} packing items`, 'success');
      setAiSuggestions([]);
      setIsAiModalOpen(false);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `trips/${trip.id}/packing`);
      } catch {
        onNotify('Could not save suggested items', 'error');
      }
    } finally {
      setSavingBatch(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-serif text-3xl italic tracking-tight">Packing list</h3>
          <p className="text-sm text-white/50 mt-1">
            Coordinate shared gear, essentials, and who is bringing what.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setAiForm((prev) => ({ ...prev, days: String(defaultDays) }));
              setIsAiModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-brand/40 text-brand text-sm font-medium hover:bg-brand/10 transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            AI starter list
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add item
          </button>
        </div>
      </div>

      {/* Progress strip */}
      <div className="glass-card p-5 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm text-white/80">
            <span className="font-mono tabular-nums text-white">{packedCount}</span> of{' '}
            <span className="font-mono tabular-nums text-white">{items.length}</span> packed
          </p>
          <span className="text-xs font-mono tabular-nums text-brand">{progressPct}% ready</span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
          <div
            className="h-full rounded-full bg-brand transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: `All (${items.length})` },
            { id: 'unpacked', label: `Unpacked (${items.length - packedCount})` },
            { id: 'packed', label: `Packed (${packedCount})` },
            {
              id: 'mine',
              label: `Assigned to me (${items.filter((i) => i.assignedToId === user?.uid).length})`,
            },
          ] as { id: FilterMode; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={cn(
              'px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors whitespace-nowrap',
              filter === tab.id
                ? 'bg-brand/15 border-brand/60 text-white'
                : 'border-white/10 text-white/55 hover:text-white hover:bg-white/[0.04]'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <div className="glass-card py-16 px-6 text-center">
          <Luggage className="w-8 h-8 text-brand mx-auto mb-3 opacity-80" />
          <p className="text-sm text-white/60 mb-5">
            No packing items yet. Add shared essentials or generate a tailored starter checklist.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setIsAiModalOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-full border border-brand/40 text-brand text-sm font-medium hover:bg-brand/10 transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              Generate with AI
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add first item
            </button>
          </div>
        </div>
      ) : groupedItems.length === 0 ? (
        <div className="glass-card py-12 px-6 text-center text-sm text-white/50">
          No items match this filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {groupedItems.map((group) => (
            <div key={group.value} className="glass-card overflow-hidden h-fit">
              <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
                <h4 className="font-serif text-xl italic">{group.label}</h4>
                <span className="text-xs font-mono tabular-nums text-white/45">
                  {group.items.filter((i) => i.packed).length}/{group.items.length}
                </span>
              </div>
              <div className="divide-y divide-white/[0.06]">
                {group.items.map((item) => {
                  const canDelete = trip.adminId === user?.uid || item.createdBy === user?.uid;
                  return (
                    <div
                      key={item.id}
                      className="px-5 py-3.5 flex items-center gap-3 hover:bg-white/[0.02] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => handleTogglePacked(item)}
                        aria-label={
                          item.packed ? `Mark ${item.name} unpacked` : `Mark ${item.name} packed`
                        }
                        className={cn(
                          'w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors',
                          item.packed
                            ? 'bg-brand border-brand text-white'
                            : 'border-white/25 hover:border-brand/70'
                        )}
                      >
                        {item.packed && <Check className="w-3.5 h-3.5" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            'text-sm transition-colors',
                            item.packed ? 'line-through text-white/40' : 'text-white'
                          )}
                        >
                          {item.name}
                          {item.quantity > 1 && (
                            <span className="ml-2 text-xs font-mono text-white/45">
                              ×{item.quantity}
                            </span>
                          )}
                        </p>
                        {item.assignedToName && (
                          <p className="text-xs text-white/45 mt-0.5 truncate">
                            {item.assignedToName}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          aria-label={`Edit ${item.name}`}
                          className="p-1.5 text-white/35 hover:text-white transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(item.id)}
                            aria-label={`Remove ${item.name}`}
                            className="p-1.5 text-white/35 hover:text-red-400 transition-colors"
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
          ))}
        </div>
      )}

      {isItemModalOpen && (
        <Modal
          title={editing ? 'Edit packing item' : 'Add packing item'}
          onClose={() => setIsItemModalOpen(false)}
        >
          <form onSubmit={handleSaveItem} className="space-y-4">
            <div>
              <label htmlFor="pack-name" className="field-label">
                Item
              </label>
              <input
                id="pack-name"
                required
                autoFocus
                maxLength={120}
                placeholder="e.g. Universal power adapter"
                className="field-input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="pack-cat" className="field-label">
                  Category
                </label>
                <select
                  id="pack-cat"
                  className="field-input bg-[#121214]"
                  value={form.category}
                  onChange={(e) =>
                    setForm({ ...form, category: e.target.value as PackingCategory })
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
                <label htmlFor="pack-qty" className="field-label">
                  Quantity
                </label>
                <input
                  id="pack-qty"
                  type="number"
                  min={1}
                  max={99}
                  className="field-input font-mono tabular-nums"
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                />
              </div>
            </div>

            <div>
              <label htmlFor="pack-assignee" className="field-label">
                Assigned traveler (optional)
              </label>
              <select
                id="pack-assignee"
                className="field-input bg-[#121214]"
                value={form.assignedToId}
                onChange={(e) => setForm({ ...form, assignedToId: e.target.value })}
              >
                <option value="">Unassigned (shared reminder)</option>
                {participants.map((p) => (
                  <option key={p.userId} value={p.userId}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setIsItemModalOpen(false)}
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
                {editing ? 'Save changes' : 'Add item'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {isAiModalOpen && (
        <Modal title="AI starter packing list" onClose={() => setIsAiModalOpen(false)}>
          <div className="space-y-5">
            <form onSubmit={handleGenerateSuggestions} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="ai-pack-days" className="field-label">
                    Trip days
                  </label>
                  <input
                    id="ai-pack-days"
                    type="number"
                    min={1}
                    max={30}
                    className="field-input font-mono tabular-nums"
                    value={aiForm.days}
                    onChange={(e) => setAiForm({ ...aiForm, days: e.target.value })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="ai-pack-weather" className="field-label">
                    Expected weather
                  </label>
                  <input
                    id="ai-pack-weather"
                    maxLength={120}
                    placeholder="e.g. humid and sunny, chance of rain"
                    className="field-input"
                    value={aiForm.weather}
                    onChange={(e) => setAiForm({ ...aiForm, weather: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="ai-pack-style" className="field-label">
                  Activities & style
                </label>
                <input
                  id="ai-pack-style"
                  maxLength={200}
                  placeholder="e.g. beach days, coastal hikes, nice dinners"
                  className="field-input"
                  value={aiForm.style}
                  onChange={(e) => setAiForm({ ...aiForm, style: e.target.value })}
                />
              </div>
              <button
                type="submit"
                disabled={aiLoading}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors disabled:opacity-50"
              >
                {aiLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                {aiLoading ? `Building list for ${trip.destination}...` : 'Generate packing list'}
              </button>
            </form>

            {aiSuggestions.length > 0 && (
              <div className="space-y-3 pt-4 border-t border-white/[0.08]">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-mono text-white/55">
                    {aiSuggestions.length} suggested items
                  </p>
                  <button
                    type="button"
                    disabled={savingBatch}
                    onClick={handleSaveAllSuggestions}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white text-black text-xs font-medium hover:bg-white/90 transition-colors disabled:opacity-50"
                  >
                    {savingBatch && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Save all ({aiSuggestions.length})
                  </button>
                </div>
                <div className="max-h-64 overflow-y-auto custom-scrollbar divide-y divide-white/[0.06] pr-1">
                  {aiSuggestions.map((s, idx) => (
                    <div
                      key={`${s.name}-${idx}`}
                      className="py-2.5 flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="text-white truncate">
                          {s.name}
                          {s.quantity > 1 && (
                            <span className="ml-1.5 text-xs font-mono text-white/45">
                              ×{s.quantity}
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-white/45">
                          {CATEGORY_LABELS[s.category] || s.category}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddSingleSuggestion(s)}
                        className="px-3 py-1 rounded-full border border-white/15 text-xs text-white/80 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
                      >
                        Add
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
