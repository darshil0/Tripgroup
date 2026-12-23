import React, { useMemo, useState } from 'react';
import { format, isValid, parseISO } from 'date-fns';
import { Check, ListChecks, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { useAuth } from '../AuthContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import type { Participant, Task, TaskPriority, Trip } from '../../types';
import { Modal } from '../Modal';
import type { ToastType } from '../Toast';
import { cn } from '../../lib/utils';

type TaskFilter = 'all' | 'open' | 'done' | 'mine';

export function TasksTab({
  trip,
  participants,
  tasks,
  onNotify,
}: {
  trip: Trip;
  participants: Participant[];
  tasks: Task[];
  onNotify: (message: string, type?: ToastType) => void;
}) {
  const { user } = useAuth();
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [isOpen, setIsOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    dueDate: '',
    priority: 'medium' as TaskPriority,
    assigneeId: '',
  });

  const filteredTasks = useMemo(() => {
    const base = tasks.filter((task) => {
      if (filter === 'open') return !task.completed;
      if (filter === 'done') return task.completed;
      if (filter === 'mine') return task.assigneeId === user?.uid;
      return true;
    });
    const priorityWeight: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };
    return [...base].sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      const pw = (priorityWeight[a.priority] ?? 1) - (priorityWeight[b.priority] ?? 1);
      if (pw !== 0) return pw;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }, [tasks, filter, user?.uid]);

  const openCreate = () => {
    setEditing(null);
    setForm({ title: '', description: '', dueDate: '', priority: 'medium', assigneeId: '' });
    setIsOpen(true);
  };

  const openEdit = (task: Task) => {
    setEditing(task);
    setForm({
      title: task.title,
      description: task.description || '',
      dueDate: task.dueDate || '',
      priority: task.priority || 'medium',
      assigneeId: task.assigneeId || '',
    });
    setIsOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !form.title.trim()) return;
    if (form.dueDate && !isValid(parseISO(form.dueDate))) {
      onNotify('Invalid due date', 'error');
      return;
    }

    const assignee = participants.find((p) => p.userId === form.assigneeId);

    setSaving(true);
    try {
      const payload = {
        title: form.title.trim().slice(0, 200),
        description: form.description.trim().slice(0, 1000) || null,
        dueDate: form.dueDate || null,
        priority: form.priority,
        assigneeId: assignee ? assignee.userId : null,
        assigneeName: assignee ? assignee.displayName.slice(0, 100) : null,
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'trips', trip.id, 'tasks', editing.id), payload);
        onNotify('Task updated', 'success');
      } else {
        await addDoc(collection(db, 'trips', trip.id, 'tasks'), {
          ...payload,
          completed: false,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
        onNotify('Task added', 'success');
      }
      setIsOpen(false);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `trips/${trip.id}/tasks`);
      } catch {
        onNotify('Could not save task', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (task: Task) => {
    try {
      await updateDoc(doc(db, 'trips', trip.id, 'tasks', task.id), {
        completed: !task.completed,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `trips/${trip.id}/tasks/${task.id}`);
      } catch {
        onNotify('Could not update task', 'error');
      }
    }
  };

  const handleDelete = async (taskId: string) => {
    try {
      await deleteDoc(doc(db, 'trips', trip.id, 'tasks', taskId));
      onNotify('Task deleted', 'info');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `trips/${trip.id}/tasks/${taskId}`);
      } catch {
        onNotify('Only the creator or trip admin can delete this task', 'error');
      }
    }
  };

  const doneCount = tasks.filter((t) => t.completed).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-serif text-3xl italic tracking-tight">Shared checklist</h3>
          <p className="text-sm text-white/50 mt-1 font-mono tabular-nums">
            {doneCount} of {tasks.length} completed
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center p-1 rounded-lg bg-white/[0.04] border border-white/10">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'open', label: 'Open' },
                { id: 'done', label: 'Done' },
                { id: 'mine', label: 'Mine' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={cn(
                  'px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
                  filter === opt.id
                    ? 'bg-white/15 text-white'
                    : 'text-white/50 hover:text-white/80'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add task
          </button>
        </div>
      </div>

      {filteredTasks.length === 0 ? (
        <div className="glass-card py-16 px-6 text-center">
          <ListChecks className="w-8 h-8 text-brand mx-auto mb-3 opacity-80" />
          <p className="text-sm text-white/60">
            {tasks.length === 0
              ? 'No checklist items yet. Add bookings, errands, or packing tasks.'
              : 'No tasks match this filter.'}
          </p>
        </div>
      ) : (
        <div className="glass-card divide-y divide-white/[0.06] overflow-hidden">
          {filteredTasks.map((task) => {
            const canDelete = trip.adminId === user?.uid || task.createdBy === user?.uid;
            const formattedDue =
              task.dueDate && isValid(parseISO(task.dueDate))
                ? format(parseISO(task.dueDate), 'MMM d')
                : null;
            return (
              <div
                key={task.id}
                className="px-5 py-4 flex items-start gap-4 hover:bg-white/[0.02] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => handleToggle(task)}
                  aria-label={task.completed ? `Mark ${task.title} incomplete` : `Complete ${task.title}`}
                  className={cn(
                    'mt-0.5 w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors',
                    task.completed
                      ? 'bg-brand border-brand text-white'
                      : 'border-white/25 hover:border-brand'
                  )}
                >
                  {task.completed && <Check className="w-3.5 h-3.5" />}
                </button>

                <div className="flex-1 min-w-0">
                  <p
                    className={cn(
                      'text-sm font-medium',
                      task.completed ? 'line-through text-white/40' : 'text-white'
                    )}
                  >
                    {task.title}
                  </p>
                  {task.description && (
                    <p className="text-xs text-white/50 mt-1">{task.description}</p>
                  )}
                  <p className="text-xs text-white/40 mt-1.5">
                    <span
                      className={cn(
                        task.priority === 'high'
                          ? 'text-red-300'
                          : task.priority === 'low'
                            ? 'text-white/45'
                            : 'text-amber-300'
                      )}
                    >
                      {task.priority} priority
                    </span>
                    {task.assigneeName && ` · ${task.assigneeName}`}
                    {formattedDue && ` · due ${formattedDue}`}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => openEdit(task)}
                    aria-label={`Edit ${task.title}`}
                    className="p-2 text-white/40 hover:text-white transition-colors"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  {canDelete && (
                    <button
                      onClick={() => handleDelete(task.id)}
                      aria-label={`Delete ${task.title}`}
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
      )}

      {isOpen && (
        <Modal title={editing ? 'Edit task' : 'Add task'} onClose={() => setIsOpen(false)}>
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label htmlFor="task-title" className="field-label">
                Task title
              </label>
              <input
                id="task-title"
                required
                autoFocus
                maxLength={200}
                placeholder="e.g. Book airport transfer"
                className="field-input"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>

            <div>
              <label htmlFor="task-desc" className="field-label">
                Notes (optional)
              </label>
              <textarea
                id="task-desc"
                maxLength={1000}
                rows={3}
                className="field-input resize-none"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="task-priority" className="field-label">
                  Priority
                </label>
                <select
                  id="task-priority"
                  className="field-input bg-[#121214]"
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value as TaskPriority })}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div>
                <label htmlFor="task-assignee" className="field-label">
                  Assignee
                </label>
                <select
                  id="task-assignee"
                  className="field-input bg-[#121214]"
                  value={form.assigneeId}
                  onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}
                >
                  <option value="">Unassigned</option>
                  {participants.map((p) => (
                    <option key={p.userId} value={p.userId}>
                      {p.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="task-due" className="field-label">
                  Due date
                </label>
                <input
                  id="task-due"
                  type="date"
                  className="field-input font-mono tabular-nums"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                />
              </div>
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
                {editing ? 'Save changes' : 'Add task'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
