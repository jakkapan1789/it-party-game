import { lazy, Suspense } from 'react';
import { MotionConfig } from 'framer-motion';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Join from './pages/Join';
import PlayerRoom from './pages/PlayerRoom';
// Host/dev pages load on demand so phones only download the player bundle.
const AdminRoom = lazy(() => import('./pages/AdminRoom'));
const AdminGames = lazy(() => import('./pages/AdminGames'));
const AdminGamePackages = lazy(() => import('./pages/AdminGamePackages'));
const AdminPackageDetail = lazy(() => import('./pages/AdminPackageDetail'));
const AdminReport = lazy(() => import('./pages/AdminReport'));
const PingPage = lazy(() => import('./pages/PingPage'));
const Styleguide = lazy(() => import('./pages/Styleguide'));
import { NightScene } from './design';
import { installAdminClickSound, installAudioUnlock } from './lib/sfx';

installAudioUnlock();
installAdminClickSound();

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
    <BrowserRouter>
      <NightScene />
      <Suspense fallback={null}>
      <Routes>
        <Route path="/" element={<Join />} />
        <Route path="/play" element={<PlayerRoom />} />
        <Route path="/admin" element={<AdminRoom />} />
        {/* the old bank editors: questions are now edited per package */}
        <Route path="/admin/questions" element={<Navigate to="/admin/games/pickImage" replace />} />
        <Route path="/admin/quiz-questions" element={<Navigate to="/admin/games/quiz" replace />} />
        <Route path="/admin/games" element={<AdminGames />} />
        <Route path="/admin/games/:gameId" element={<AdminGamePackages />} />
        <Route path="/admin/games/:gameId/:packageId" element={<AdminPackageDetail />} />
        <Route path="/admin/report" element={<AdminReport />} />
        <Route path="/ping" element={<PingPage />} />
        <Route path="/styleguide" element={<Styleguide />} />
        <Route path="*" element={<Join />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
    </MotionConfig>
  );
}
