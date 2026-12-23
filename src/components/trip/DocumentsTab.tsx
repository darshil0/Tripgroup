import React, { useMemo, useState } from 'react';
import { ExternalLink, FileText, Loader2, Plus, Trash2 } from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp } from 'firebase/firestore';
import { useAuth } from '../AuthContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { sanitizeHttpUrl } from '../../lib/security';
import type { DocumentCategory, Trip, TripDocument } from '../../types';
import { Modal } from '../Modal';
import type { ToastType } from '../Toast';
import { cn } from '../../lib/utils';

const DOC_CATEGORIES: { value: DocumentCategory; label: string }[] = [
  { value: 'flight', label: 'Flight' },
  { value: 'hotel', label: 'Hotel' },
  { value: 'excursion', label: 'Excursion' },
  { value: 'general', label: 'General' },
];

export function DocumentsTab({
  trip,
  documents,
  onNotify,
}: {
  trip: Trip;
  documents: TripDocument[];
  onNotify: (message: string, type?: ToastType) => void;
}) {
  const { user } = useAuth();
  const [filter, setFilter] = useState<'all' | DocumentCategory>('all');
  const [isOpen, setIsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', url: '', type: 'flight' as DocumentCategory });

  const filteredDocs = useMemo(
    () => (filter === 'all' ? documents : documents.filter((d) => d.type === filter)),
    [documents, filter]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !form.name.trim()) return;

    const safeUrl = sanitizeHttpUrl(form.url);
    if (!safeUrl) {
      onNotify('Enter a valid http:// or https:// URL', 'error');
      return;
    }

    setSaving(true);
    try {
      await addDoc(collection(db, 'trips', trip.id, 'documents'), {
        name: form.name.trim().slice(0, 120),
        url: safeUrl,
        type: form.type,
        uploadedById: user.uid,
        createdAt: serverTimestamp(),
      });
      setForm({ name: '', url: '', type: 'flight' });
      setIsOpen(false);
      onNotify('Document link saved', 'success');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `trips/${trip.id}/documents`);
      } catch {
        onNotify('Could not save document link', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (docId: string) => {
    try {
      await deleteDoc(doc(db, 'trips', trip.id, 'documents', docId));
      onNotify('Document removed', 'info');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `trips/${trip.id}/documents/${docId}`);
      } catch {
        onNotify('Only the uploader or trip admin can delete this link', 'error');
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-serif text-3xl italic tracking-tight">Shared documents</h3>
          <p className="text-sm text-white/50 mt-1">
            Keep flight confirmations, hotel vouchers, and booking links in one place.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center p-1 rounded-lg bg-white/[0.04] border border-white/10">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={cn(
                'px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
                filter === 'all' ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white/80'
              )}
            >
              All
            </button>
            {DOC_CATEGORIES.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => setFilter(c.value)}
                className={cn(
                  'px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
                  filter === c.value
                    ? 'bg-white/15 text-white'
                    : 'text-white/50 hover:text-white/80'
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
          <button
            onClick={() => setIsOpen(true)}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add link
          </button>
        </div>
      </div>

      {filteredDocs.length === 0 ? (
        <div className="glass-card py-16 px-6 text-center">
          <FileText className="w-8 h-8 text-brand mx-auto mb-3 opacity-80" />
          <p className="text-sm text-white/60">
            {documents.length === 0
              ? 'No document links shared yet.'
              : 'No documents in this category.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredDocs.map((d) => {
            const safeUrl = sanitizeHttpUrl(d.url);
            const canDelete = trip.adminId === user?.uid || d.uploadedById === user?.uid;
            return (
              <div key={d.id} className="glass-card p-6 flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <FileText className="w-5 h-5 text-brand shrink-0 mt-0.5" />
                  {canDelete && (
                    <button
                      onClick={() => handleDelete(d.id)}
                      aria-label={`Delete ${d.name}`}
                      className="text-white/40 hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="text-base font-medium text-white truncate">{d.name}</h4>
                  <p className="text-xs text-white/45 mt-1 capitalize">{d.type}</p>
                </div>
                {safeUrl ? (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 py-2 px-4 rounded-xl border border-white/15 text-xs font-medium text-white hover:bg-white/[0.06] transition-colors"
                  >
                    Open link
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                ) : (
                  <span className="text-xs text-red-300">Invalid URL</span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {isOpen && (
        <Modal title="Add document link" onClose={() => setIsOpen(false)}>
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label htmlFor="doc-name" className="field-label">
                Title
              </label>
              <input
                id="doc-name"
                required
                autoFocus
                maxLength={120}
                placeholder="e.g. Outbound flight confirmation"
                className="field-input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>

            <div>
              <label htmlFor="doc-url" className="field-label">
                Link URL
              </label>
              <input
                id="doc-url"
                required
                type="url"
                maxLength={1000}
                placeholder="https://..."
                className="field-input font-mono text-xs"
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
              />
            </div>

            <div>
              <label htmlFor="doc-cat" className="field-label">
                Category
              </label>
              <select
                id="doc-cat"
                className="field-input bg-[#121214]"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as DocumentCategory })}
              >
                {DOC_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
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
                Save link
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
