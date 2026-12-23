import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
} from 'firebase/auth';
import { auth, db } from '../lib/firebase';
import { doc, setDoc, getDoc, serverTimestamp } from 'firebase/firestore';

interface AuthContextType {
  user: User | null;
  authReady: boolean;
  loading: boolean;
  authError: string | null;
  signIn: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setAuthError(null);
      try {
        if (nextUser) {
          setUser(nextUser);
          const userRef = doc(db, 'users', nextUser.uid);
          try {
            const userDoc = await getDoc(userRef);
            if (!userDoc.exists()) {
              const displayName = (
                nextUser.displayName ||
                nextUser.email?.split('@')[0] ||
                'Traveler'
              ).slice(0, 100);
              const email = (nextUser.email || '').slice(0, 200);
              if (email.length >= 3) {
                await setDoc(userRef, {
                  displayName,
                  email,
                  photoURL: nextUser.photoURL ? nextUser.photoURL.slice(0, 500) : null,
                  createdAt: serverTimestamp(),
                });
              }
            }
          } catch (syncError) {
            console.error('Profile sync error:', syncError);
          }
        } else {
          setUser(null);
        }
      } catch (error) {
        console.error('Auth state error:', error);
        setAuthError('Could not restore your session. Please sign in again.');
      } finally {
        setAuthReady(true);
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const signIn = async () => {
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in could not be completed. Please try again.');
      }
      throw error;
    }
  };

  const logout = async () => {
    setAuthError(null);
    await signOut(auth);
  };

  return (
    <AuthContext.Provider value={{ user, authReady, loading, authError, signIn, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
