import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';

export type CloudSyncState = 'disconnected' | 'syncing' | 'synced' | 'error';

export interface CloudSyncStatusInfo {
  state: CloudSyncState;
  lastSyncedAt: string | null;
  error: string | null;
  counts?: {
    agents: number;
    memories: number;
    workflows: number;
    tasks: number;
    conversations: number;
    documents: number;
    businessRecords?: number;
  };
}

interface FirebaseContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  syncStatus: CloudSyncStatusInfo;
  setSyncStatus: React.Dispatch<React.SetStateAction<CloudSyncStatusInfo>>;
  signInWithGoogle: () => Promise<User>;
  signOutFirebase: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatusInfo>({
    state: 'disconnected',
    lastSyncedAt: null,
    error: null,
  });

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setFirebaseUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setSyncStatus((prev) => ({
          ...prev,
          state: 'disconnected',
          error: null,
        }));
      }
    });
    return unsub;
  }, []);

  const signInWithGoogle = async (): Promise<User> => {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  };

  const signOutFirebase = async (): Promise<void> => {
    await firebaseSignOut(auth);
  };

  return (
    <FirebaseContext.Provider
      value={{
        authReady,
        firebaseUser,
        syncStatus,
        setSyncStatus,
        signInWithGoogle,
        signOutFirebase,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

export function useFirebaseAuth(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseProvider');
  }
  return ctx;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class WorkspaceErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Unexpected workspace error' };
  }

  componentDidCatch(error: Error) {
    console.error('Workspace ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string; path?: string };
        if (parsed?.error) {
          friendly = `Cloud storage error (${parsed.operationType || 'sync'} at ${parsed.path || 'workspace'}): ${parsed.error}`;
        }
      } catch {
        // Keep raw message
      }

      return (
        <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[var(--surface)] border border-[#8A003C] rounded-xl p-6 space-y-4">
            <h1 className="font-display text-lg font-bold text-[#FF80AB]">
              Workspace Recovery
            </h1>
            <p className="text-xs text-[var(--text)]/85 break-words leading-relaxed">
              {friendly}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="px-4 py-2 rounded-lg bg-[var(--accent-1)] text-[#141417] text-xs font-semibold cursor-pointer"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
