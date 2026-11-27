/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { LandingView } from './components/LandingView.tsx';
import { PublicShareView } from './components/PublicShareView.tsx';
import { WorkspaceShell } from './components/WorkspaceShell.tsx';

function PrimeRouter() {
  const { firebaseUser, loading, authError, signInWithGoogle } = useAuth();
  const [darkMode, setDarkMode] = useState(false);

  const [shareToken, setShareToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('share');
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  if (shareToken) {
    return (
      <PublicShareView
        shareToken={shareToken}
        onGoHome={() => {
          window.history.replaceState({}, '', '/');
          setShareToken(null);
        }}
      />
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
          Loading Prime workspace...
        </p>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <LandingView
        onSignIn={signInWithGoogle}
        authError={authError}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((prev) => !prev)}
      />
    );
  }

  return (
    <WorkspaceShell
      darkMode={darkMode}
      onToggleDark={() => setDarkMode((prev) => !prev)}
    />
  );
}

export default function App() {
  return (
    <AuthProvider>
      <PrimeRouter />
    </AuthProvider>
  );
}
