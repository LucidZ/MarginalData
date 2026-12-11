import { Suspense, lazy } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import HomePage from "./pages/HomePage";
import AboutPage from "./pages/AboutPage";
import LoadingSpinner from "./components/LoadingSpinner";
import NotFound from "./pages/NotFound";
import UmamiPageTracker from "./components/UmamiPageTracker";
import Header from "./components/Header";
import Footer from "./components/Footer";
import { ROUTES } from "./routes";

// Unlisted while in progress: reachable by URL, kept out of ROUTES (and so
// out of the homepage feed and static-page generation) until it ships.
const FlagScratchPad = lazy(() => import("./2026/FlagColors/ScratchPad"));
const FlagColorPropensity = lazy(() => import("./2026/FlagColors/Propensity"));
const FlagColorPalettes = lazy(() => import("./2026/FlagColors/Palettes"));

// Hoisted to module scope so lazy() is only called once per route, not on every render.
const lazyRoutes = ROUTES.map((route) => ({
  path: route.path,
  Component: lazy(route.component),
}));

function App() {
  return (
    <Router>
      <UmamiPageTracker />
      <Header />
      <main className="site-main">
        <Suspense fallback={<LoadingSpinner />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/about" element={<AboutPage />} />
            {lazyRoutes.map(({ path, Component }) => (
              <Route key={path} path={path} element={<Component />} />
            ))}
            <Route path="/2026/FlagScratchPad" element={<FlagScratchPad />} />
            <Route path="/2026/FlagColorPropensity" element={<FlagColorPropensity />} />
            <Route path="/2026/FlagColorPalettes" element={<FlagColorPalettes />} />
            <Route path="/2026/FlagColors" element={<Navigate to="/2026/FlagScratchPad" replace />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
    </Router>
  );
}

export default App;
