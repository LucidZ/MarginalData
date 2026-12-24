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

// Work in progress, deliberately not in ROUTES (every ROUTES entry lands on the homepage feed).
const BoulderBikeNet = lazy(() => import("./2026/BoulderBikeNet"));

// Unlisted: reachable by URL, kept out of ROUTES (and so out of the homepage
// feed and static-page generation).
const FlagScratchPad = lazy(() => import("./2026/FlagColors/ScratchPad"));
const FlagColorPalettes = lazy(() => import("./2026/FlagColors/Palettes"));

// I-70 sketches behind the SkiWeekends story, unlisted the same way.
// /2026/I70Widgets is the index that links them all.
const I70Crossfilter = lazy(() => import("./2026/I70Crossfilter"));
const I70Traffic = lazy(() => import("./2026/I70Traffic"));
const I70Widgets = lazy(() => import("./2026/I70Widgets"));
const I70FlowVsSpeed = lazy(() => import("./2026/I70Widgets/FlowVsSpeed"));
const I70TwoCounters = lazy(() => import("./2026/I70Widgets/TwoCounters"));
const I70DailyVsPeak = lazy(() => import("./2026/I70Widgets/DailyVsPeak"));
const I70TravelTime = lazy(() => import("./2026/I70Widgets/TravelTime"));
const I70BrakeWave = lazy(() => import("./2026/I70Widgets/BrakeWave"));
const I70PopVsWeekend = lazy(() => import("./2026/I70Widgets/PopVsWeekend"));
const I70WeekendSpread = lazy(() => import("./2026/I70Widgets/WeekendSpread"));
const I70HeroCurve = lazy(() => import("./2026/I70Widgets/HeroCurve"));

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
            <Route path="/2026/BoulderBikeNet" element={<BoulderBikeNet />} />
            <Route path="/2026/I70Crossfilter" element={<I70Crossfilter />} />
            <Route path="/2026/I70Traffic" element={<I70Traffic />} />
            <Route path="/2026/I70Widgets" element={<I70Widgets />} />
            <Route path="/2026/I70Widgets/FlowVsSpeed" element={<I70FlowVsSpeed />} />
            <Route path="/2026/I70Widgets/TwoCounters" element={<I70TwoCounters />} />
            <Route path="/2026/I70Widgets/DailyVsPeak" element={<I70DailyVsPeak />} />
            <Route path="/2026/I70Widgets/TravelTime" element={<I70TravelTime />} />
            <Route path="/2026/I70Widgets/BrakeWave" element={<I70BrakeWave />} />
            <Route path="/2026/I70Widgets/PopVsWeekend" element={<I70PopVsWeekend />} />
            <Route path="/2026/I70Widgets/WeekendSpread" element={<I70WeekendSpread />} />
            <Route path="/2026/I70Widgets/HeroCurve" element={<I70HeroCurve />} />
            <Route path="/2026/I70Widgets/WeekendStory" element={<Navigate to="/2026/SkiWeekends" replace />} />
            {lazyRoutes.map(({ path, Component }) => (
              <Route key={path} path={path} element={<Component />} />
            ))}
            <Route path="/2026/FlagScratchPad" element={<FlagScratchPad />} />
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
