// frontend/src/App.tsx
import React, { useEffect, useSyncExternalStore } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, createRoutesFromElements, Navigate, Route, RouterProvider } from 'react-router-dom';
import { communityEnabled } from './lib/features';
import { getLang, onLangChange } from './lib/i18n.mts';
import { auth } from './lib/auth';
import { clearOtherTabAccounts } from './lib/tabFiles';
import { clearOtherNoteAccounts } from './lib/noteFiles';
import { HomePage } from './pages/HomePage';
import { ChordsPage } from './pages/ChordsPage';
import { PracticePage } from './pages/PracticePage';
import { LogPage } from './pages/LogPage';
import { SettingsPage } from './pages/SettingsPage';
import { NotesPage } from './pages/NotesPage';
import { NoteDetailPage } from './pages/NoteDetailPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { ProgressionsPage } from './pages/ProgressionsPage';
import { CommunityPage } from './pages/CommunityPage';
import { ProfilePage } from './pages/ProfilePage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function CommunityRoute(): React.ReactElement {
  return communityEnabled() ? <CommunityPage /> : <Navigate to="/" replace />;
}

function LocalizedPage({ page }: { page: React.ReactNode }): React.ReactNode {
  useSyncExternalStore(onLangChange, getLang);
  // Route definitions are static. Render a fresh element when the language changes.
  return React.isValidElement(page) ? React.cloneElement(page) : page;
}

const routes = createRoutesFromElements(
  <>
    <Route path="/" element={<HomePage />} />
    <Route path="/index.html" element={<HomePage />} />
    <Route path="/chords.html" element={<ChordsPage />} />
    <Route path="/practice.html" element={<PracticePage />} />
    <Route path="/log.html" element={<LogPage />} />
    <Route path="/progressions.html" element={<ProgressionsPage />} />
    <Route path="/notes.html" element={<NotesPage />} />
    <Route path="/note.html" element={<NoteDetailPage />} />
    <Route path="/settings.html" element={<SettingsPage />} />
    <Route path="/privacy.html" element={<PrivacyPage />} />
    <Route path="/community.html" element={<CommunityRoute />} />
    <Route path="/profile.html" element={<ProfilePage />} />
  </>,
);

const router = createBrowserRouter([
  ...routes.map((route) => ({ ...route, element: <LocalizedPage page={route.element} /> })),
  { path: '*', element: null },
]);

export function App(): React.ReactElement {
  useEffect(() => {
    let stopped = false;
    let unsubscribe: (() => void) | undefined;
    let previous: string | null | undefined;
    const subscribe = () => {
      if (stopped) return;
      unsubscribe = auth.onChange(({ user }) => {
        const uid = user?.id ?? null;
        if (previous === uid) return;
        previous = uid;
        void clearOtherTabAccounts(uid);
        void clearOtherNoteAccounts(uid);
      });
    };
    void auth.getAccessToken().then(subscribe, subscribe);
    return () => { stopped = true; unsubscribe?.(); };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

export default App;
