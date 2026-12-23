import React, { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { MessageSquare, Send, Trash2 } from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp } from 'firebase/firestore';
import { useAuth } from '../AuthContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { getInitials } from '../../lib/security';
import type { Message, Trip } from '../../types';
import type { ToastType } from '../Toast';
import { cn } from '../../lib/utils';

export function ChatTab({
  trip,
  messages,
  onNotify,
}: {
  trip: Trip;
  messages: Message[];
  onNotify: (message: string, type?: ToastType) => void;
}) {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim().slice(0, 1000);
    if (!trimmed || !user || sending) return;

    setSending(true);
    try {
      await addDoc(collection(db, 'trips', trip.id, 'messages'), {
        text: trimmed,
        userId: user.uid,
        userName: (user.displayName || user.email?.split('@')[0] || 'Traveler').slice(0, 100),
        createdAt: serverTimestamp(),
      });
      setText('');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `trips/${trip.id}/messages`);
      } catch {
        onNotify('Could not send message', 'error');
      }
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (messageId: string) => {
    try {
      await deleteDoc(doc(db, 'trips', trip.id, 'messages', messageId));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `trips/${trip.id}/messages/${messageId}`);
      } catch {
        onNotify('Could not delete message', 'error');
      }
    }
  };

  return (
    <div className="glass-card flex flex-col h-[64vh] min-h-[420px] overflow-hidden">
      <div className="flex-1 overflow-y-auto p-6 space-y-5 custom-scrollbar">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-white/45">
            <MessageSquare className="w-8 h-8 text-brand opacity-70 mb-3" />
            <p className="font-serif text-xl italic text-white/80 mb-1">No messages yet</p>
            <p className="text-sm">Start coordinating flights, lodging, and meetups here.</p>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.userId === user?.uid;
            const canDelete = isMine || trip.adminId === user?.uid;
            return (
              <div
                key={m.id}
                className={cn(
                  'group flex flex-col max-w-[78%]',
                  isMine ? 'ml-auto items-end' : 'items-start'
                )}
              >
                <div className="flex items-center gap-2 mb-1.5 text-xs text-white/45">
                  {!isMine && (
                    <span className="w-5 h-5 rounded-full bg-brand/20 text-brand text-[10px] font-medium inline-flex items-center justify-center">
                      {getInitials(m.userName)}
                    </span>
                  )}
                  <span>{m.userName}</span>
                  {m.createdAt > 0 && (
                    <span className="font-mono tabular-nums text-white/35">
                      {format(new Date(m.createdAt), 'HH:mm')}
                    </span>
                  )}
                  {canDelete && (
                    <button
                      onClick={() => handleDelete(m.id)}
                      aria-label="Delete message"
                      className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-white/35 hover:text-red-400 transition-opacity"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <div
                  className={cn(
                    'px-4 py-2.5 rounded-2xl text-sm leading-relaxed break-words',
                    isMine
                      ? 'bg-brand text-white rounded-tr-sm'
                      : 'bg-white/[0.08] text-white/90 rounded-tl-sm'
                  )}
                >
                  {m.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={sendMessage}
        className="p-4 border-t border-white/[0.08] bg-white/[0.02] flex items-center gap-3"
      >
        <input
          maxLength={1000}
          placeholder="Write a message to the group..."
          className="field-input flex-1"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button
          type="submit"
          disabled={!text.trim() || sending}
          aria-label="Send message"
          className="w-10 h-10 rounded-full bg-brand text-white flex items-center justify-center hover:bg-brand/90 transition-colors disabled:opacity-40 shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
