import React, { useState } from 'react';
import { BarChart3, Check, Loader2, Lock, Plus, Trash2, Unlock } from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { useAuth } from '../AuthContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import type { Poll, PollType, Trip } from '../../types';
import { Modal } from '../Modal';
import type { ToastType } from '../Toast';
import { cn } from '../../lib/utils';

export function PollsTab({
  trip,
  polls,
  participantCount,
  onNotify,
}: {
  trip: Trip;
  polls: Poll[];
  participantCount: number;
  onNotify: (message: string, type?: ToastType) => void;
}) {
  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [question, setQuestion] = useState('');
  const [pollType, setPollType] = useState<PollType>('general');
  const [options, setOptions] = useState<string[]>(['', '']);

  const addOption = () => {
    if (options.length < 8) setOptions([...options, '']);
  };

  const removeOption = (index: number) => {
    if (options.length > 2) {
      setOptions(options.filter((_, i) => i !== index));
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleanQuestion = question.trim().slice(0, 200);
    const cleanOptions = options
      .map((label, idx) => ({ id: `opt_${idx + 1}`, label: label.trim().slice(0, 120) }))
      .filter((o) => o.label.length > 0);

    if (!cleanQuestion || cleanOptions.length < 2) {
      onNotify('Enter a question and at least two options', 'error');
      return;
    }

    setSaving(true);
    try {
      await addDoc(collection(db, 'trips', trip.id, 'polls'), {
        question: cleanQuestion,
        type: pollType,
        options: cleanOptions,
        votes: {},
        closed: false,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
      setQuestion('');
      setPollType('general');
      setOptions(['', '']);
      setIsOpen(false);
      onNotify('Poll created', 'success');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `trips/${trip.id}/polls`);
      } catch {
        onNotify('Could not create poll', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleVote = async (poll: Poll, optionId: string) => {
    if (!user || poll.closed) return;
    if (!poll.options.some((opt) => opt.id === optionId)) return;
    try {
      const pollRef = doc(db, 'trips', trip.id, 'polls', poll.id);
      await updateDoc(pollRef, { [`votes.${user.uid}`]: optionId });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `trips/${trip.id}/polls/${poll.id}`);
      } catch {
        onNotify('Could not record vote', 'error');
      }
    }
  };

  const handleToggleClosed = async (poll: Poll) => {
    try {
      await updateDoc(doc(db, 'trips', trip.id, 'polls', poll.id), {
        closed: !poll.closed,
      });
      onNotify(poll.closed ? 'Poll reopened' : 'Poll closed', 'info');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `trips/${trip.id}/polls/${poll.id}`);
      } catch {
        onNotify('Only the poll creator or trip admin can change status', 'error');
      }
    }
  };

  const handleDelete = async (pollId: string) => {
    try {
      await deleteDoc(doc(db, 'trips', trip.id, 'polls', pollId));
      onNotify('Poll deleted', 'info');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `trips/${trip.id}/polls/${pollId}`);
      } catch {
        onNotify('Could not delete poll', 'error');
      }
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-serif text-3xl italic tracking-tight">Group polls</h3>
          <p className="text-sm text-white/50 mt-1">
            Vote on dates, destinations, hotels, or group plans.
          </p>
        </div>
        <button
          onClick={() => setIsOpen(true)}
          className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          New poll
        </button>
      </div>

      {polls.length === 0 ? (
        <div className="glass-card py-20 px-6 text-center">
          <BarChart3 className="w-8 h-8 text-brand mx-auto mb-4 opacity-80" />
          <p className="font-serif text-2xl italic mb-2">No polls open</p>
          <p className="text-sm text-white/50 max-w-md mx-auto mb-6">
            Start a quick vote to lock in dates, neighborhoods, or must-do activities with everyone.
          </p>
          <button
            onClick={() => setIsOpen(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Create first poll
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {polls.map((poll) => {
            const votes = poll.votes || {};
            const totalVotes = Object.keys(votes).length;
            const myVote = user ? votes[user.uid] : undefined;
            const canManage = trip.adminId === user?.uid || poll.createdBy === user?.uid;

            return (
              <article key={poll.id} className="glass-card p-6 flex flex-col gap-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-mono text-white/45 mb-1">
                      {poll.type} · {poll.closed ? 'Closed' : 'Open'} · {totalVotes}/
                      {Math.max(participantCount, totalVotes)} voted
                    </p>
                    <h4 className="font-serif text-2xl italic text-white">{poll.question}</h4>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => handleToggleClosed(poll)}
                        aria-label={poll.closed ? 'Reopen poll' : 'Close poll'}
                        className="p-2 text-white/40 hover:text-white transition-colors"
                      >
                        {poll.closed ? (
                          <Unlock className="w-4 h-4" />
                        ) : (
                          <Lock className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        onClick={() => handleDelete(poll.id)}
                        aria-label="Delete poll"
                        className="p-2 text-white/40 hover:text-red-400 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-2.5">
                  {poll.options.map((opt) => {
                    const count = Object.values(votes).filter((v) => v === opt.id).length;
                    const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                    const selected = myVote === opt.id;

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={poll.closed}
                        onClick={() => handleVote(poll, opt.id)}
                        className={cn(
                          'w-full text-left rounded-xl border p-3.5 relative overflow-hidden transition-colors disabled:cursor-default',
                          selected
                            ? 'border-brand/70 bg-brand/[0.08]'
                            : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                        )}
                      >
                        <div
                          className={cn(
                            'absolute inset-y-0 left-0 transition-all duration-300',
                            selected ? 'bg-brand/20' : 'bg-white/[0.05]'
                          )}
                          style={{ width: `${pct}%` }}
                        />
                        <div className="relative z-10 flex items-center justify-between gap-3">
                          <span className="flex items-center gap-2 text-sm text-white">
                            {selected && <Check className="w-4 h-4 text-brand shrink-0" />}
                            <span>{opt.label}</span>
                          </span>
                          <span className="text-xs font-mono tabular-nums text-white/65 shrink-0">
                            {count} ({pct}%)
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {isOpen && (
        <Modal title="Create poll" onClose={() => setIsOpen(false)}>
          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <label htmlFor="poll-type" className="field-label">
                Category
              </label>
              <select
                id="poll-type"
                className="field-input bg-[#121214]"
                value={pollType}
                onChange={(e) => setPollType(e.target.value as PollType)}
              >
                <option value="date">Dates</option>
                <option value="destination">Destination</option>
                <option value="general">General decision</option>
              </select>
            </div>

            <div>
              <label htmlFor="poll-q" className="field-label">
                Question
              </label>
              <input
                id="poll-q"
                required
                autoFocus
                maxLength={200}
                placeholder="e.g. Which weekend works best?"
                className="field-input"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-white/60">Options</span>
                {options.length < 8 && (
                  <button
                    type="button"
                    onClick={addOption}
                    className="text-xs text-brand hover:underline"
                  >
                    + Add option
                  </button>
                )}
              </div>
              {options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    maxLength={120}
                    placeholder={`Option ${idx + 1}`}
                    className="field-input flex-1"
                    value={opt}
                    onChange={(e) => {
                      const next = [...options];
                      next[idx] = e.target.value;
                      setOptions(next);
                    }}
                  />
                  {options.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removeOption(idx)}
                      aria-label={`Remove option ${idx + 1}`}
                      className="p-2 text-white/40 hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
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
                Publish poll
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
