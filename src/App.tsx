import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  Download,
  Eye,
  EyeOff,
  GraduationCap,
  Layers,
  Map as MapIcon,
  PanelLeftClose,
  PanelLeftOpen,
  Volume2,
  VolumeX,
} from 'lucide-react';
import streetsData from './data/leHavreStreets.json';
import { HavreMapCanvas, type MapFocusTarget } from './components/HavreMapCanvas';
import { InstallShareModal } from './components/InstallShareModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  QuizPanel,
  type QuizFormat,
  type SprintSummary,
} from './components/QuizPanel';
import { StreetPlaqueCard } from './components/StreetPlaqueCard';
import { StreetSearchBox } from './components/StreetSearchBox';
import { StreetsListPanel } from './components/StreetsListPanel';
import {
  playCorrectSound,
  playRevealSound,
  playWrongSound,
} from './utils/soundFx';
import type {
  ActiveTab,
  LatLngLiteral,
  MapLayerType,
  MasteryStatus,
  ProgressMap,
  QuizMode,
  QuizQuestion,
  QuizResult,
  SectorFilter,
  StreetGeometry,
  StreetRecord,
} from './types/streets';
import {
  fetchStreetGeometry,
  loadProgress,
  loadQuizStats,
  recordQuizOutcome,
  reverseLookupStreet,
  saveProgress,
  saveQuizStats,
  upsertMasteryStatus,
} from './services/streetService';
import {
  computePathsLengthMeters,
  computeProgressStats,
  computeTrainingRank,
  evaluateLocateGuess,
  filterPoolForQuiz,
  getPathsBounds,
  LE_HAVRE_CENTER,
  LE_HAVRE_CITY_OVERVIEW_ZOOM,
  pickQuizQuestion,
  type PathBounds,
} from './utils/streetLogic';

const STREET_CATALOG = streetsData as StreetRecord[];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('map');
  const [panelOpen, setPanelOpen] = useState(true);
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(true);
  const [installModalOpen, setInstallModalOpen] = useState(false);

  // Map view state — street labels hidden by default for true firefighter training
  const [hideLabels, setHideLabels] = useState(true);
  const [mapLayer, setMapLayer] = useState<MapLayerType>('roadmap');
  const [focusTarget, setFocusTarget] = useState<MapFocusTarget | null>(null);
  const nonceRef = useRef(1);

  // Explore street state
  const [selectedStreet, setSelectedStreet] = useState<StreetRecord | null>(null);
  const [selectedGeometry, setSelectedGeometry] = useState<StreetGeometry | null>(null);
  const [clickPoint, setClickPoint] = useState<LatLngLiteral | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [geometryLoading, setGeometryLoading] = useState(false);
  const [lookupSource, setLookupSource] = useState<'ban' | 'offline' | 'none' | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const geometryReqIdRef = useRef(0);

  // Persisted mastery & quiz stats
  const [progress, setProgress] = useState<ProgressMap>(() => loadProgress());
  const [quizStats, setQuizStats] = useState(() => loadQuizStats());

  // Quiz & feedback state
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [quizMode, setQuizMode] = useState<QuizMode>('identify');
  const [quizFormat, setQuizFormat] = useState<QuizFormat>('sprint5');
  const [quizSector, setQuizSector] = useState<SectorFilter>('all');
  const [quizQuestion, setQuizQuestion] = useState<QuizQuestion | null>(null);
  const [quizResult, setQuizResult] = useState<QuizResult | null>(null);
  const [quizStreak, setQuizStreak] = useState(0);
  const [evaluatingGuess, setEvaluatingGuess] = useState(false);
  const [sprintStep, setSprintStep] = useState(1);
  const [sprintScore, setSprintScore] = useState(0);
  const [sprintStartedAt, setSprintStartedAt] = useState<number>(() => Date.now());
  const [sprintSummary, setSprintSummary] = useState<SprintSummary | null>(null);

  // Persist progress & quiz stats to localStorage
  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  useEffect(() => {
    saveQuizStats(quizStats);
  }, [quizStats]);

  const quizPool = useMemo(
    () => filterPoolForQuiz(STREET_CATALOG, progress, quizSector),
    [progress, quizSector]
  );

  const streetLengthMeters = useMemo(
    () =>
      selectedGeometry && selectedGeometry.paths.length > 0
        ? computePathsLengthMeters(selectedGeometry.paths)
        : null,
    [selectedGeometry]
  );

  const liveRank = useMemo(() => {
    const stats = computeProgressStats(STREET_CATALOG, progress);
    return computeTrainingRank(stats.mastered, quizStats.totalCorrect);
  }, [progress, quizStats.totalCorrect]);

  const requestFocus = useCallback((center: LatLngLiteral, zoom?: number) => {
    nonceRef.current += 1;
    setFocusTarget({ center, zoom, bounds: null, nonce: nonceRef.current });
  }, []);

  const requestFitBounds = useCallback(
    (fallbackCenter: LatLngLiteral, bounds: PathBounds, maxZoom = 16) => {
      nonceRef.current += 1;
      setFocusTarget({
        center: fallbackCenter,
        bounds,
        maxZoom,
        nonce: nonceRef.current,
      });
    },
    []
  );

  const loadGeometryForStreet = useCallback(
    (street: StreetRecord, autoFitMaxZoom?: number) => {
      const reqId = ++geometryReqIdRef.current;
      setGeometryLoading(true);
      setSelectedGeometry(null);
      fetchStreetGeometry(street.name, street.postcode, street.city || 'Le Havre').then(
        (geo) => {
          if (geometryReqIdRef.current !== reqId) return;
          setSelectedGeometry(geo);
          setGeometryLoading(false);
          if (geo.quartier) {
            setSelectedStreet((prev) =>
              prev && prev.id === street.id ? { ...prev, quartier: geo.quartier } : prev
            );
          }
          if (autoFitMaxZoom && geo.paths.length > 0) {
            const bounds = getPathsBounds(geo.paths);
            if (bounds) {
              requestFitBounds({ lat: street.lat, lng: street.lng }, bounds, autoFitMaxZoom);
            }
          }
        }
      );
    },
    [requestFitBounds]
  );

  const startNextQuizQuestion = useCallback(
    (mode: QuizMode, sector: SectorFilter, previousId: string | null = null) => {
      const pool = filterPoolForQuiz(STREET_CATALOG, progress, sector);
      const q = pickQuizQuestion(pool, STREET_CATALOG, mode, previousId);
      setQuizQuestion(q);
      setQuizResult(null);
      setClickPoint(null);
      setHideLabels(true);

      if (q) {
        setSelectedStreet(q.target);
        if (mode === 'identify') {
          // Frame street with surrounding quartiers & Le Havre context, then auto-fit full path
          requestFocus({ lat: q.target.lat, lng: q.target.lng }, 14);
          loadGeometryForStreet(q.target, 15);
        } else {
          loadGeometryForStreet(q.target);
          // Zoom out to whole Le Havre / sector so player searches the map
          requestFocus(
            sector === '76610'
              ? { lat: 49.505, lng: 0.138 }
              : sector === '76620'
              ? { lat: 49.512, lng: 0.102 }
              : LE_HAVRE_CENTER,
            sector === 'all' ? LE_HAVRE_CITY_OVERVIEW_ZOOM : 14
          );
        }
      } else {
        setSelectedStreet(null);
        setSelectedGeometry(null);
      }
    },
    [progress, loadGeometryForStreet, requestFocus]
  );

  const startSprint = useCallback(
    (mode: QuizMode, sector: SectorFilter) => {
      setSprintStep(1);
      setSprintScore(0);
      setSprintSummary(null);
      setSprintStartedAt(Date.now());
      startNextQuizQuestion(mode, sector, null);
    },
    [startNextQuizQuestion]
  );

  const handleAdvanceQuiz = useCallback(() => {
    if (quizFormat === 'sprint5' && quizResult && sprintStep >= 5) {
      const elapsedSec = Math.max(1, Math.round((Date.now() - sprintStartedAt) / 1000));
      setSprintSummary({ score: sprintScore, total: 5, elapsedSec });
      return;
    }
    if (quizFormat === 'sprint5') {
      setSprintStep((s) => s + 1);
    }
    startNextQuizQuestion(quizMode, quizSector, quizQuestion?.target.id ?? null);
  }, [
    quizFormat,
    quizResult,
    sprintStep,
    sprintStartedAt,
    sprintScore,
    quizMode,
    quizSector,
    quizQuestion,
    startNextQuizQuestion,
  ]);

  // Allow Enter key on desktop to advance swiftly in Quiz
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      if (activeTab !== 'quiz' || !quizResult || sprintSummary) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      handleAdvanceQuiz();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, quizResult, sprintSummary, handleAdvanceQuiz]);

  // Switch tab behavior
  const handleTabChange = (tab: ActiveTab) => {
    setActiveTab(tab);
    setPanelOpen(true);
    setMobileSheetExpanded(true);

    if (tab === 'quiz') {
      if (!quizQuestion) {
        if (quizFormat === 'sprint5') {
          startSprint(quizMode, quizSector);
        } else {
          startNextQuizQuestion(quizMode, quizSector, null);
        }
      } else {
        setHideLabels(true);
      }
    }
  };

  // Selecting a street from search bar or StreetsListPanel
  const handleSelectCatalogStreet = (street: StreetRecord) => {
    setActiveTab('map');
    setPanelOpen(true);
    setMobileSheetExpanded(true);
    setLookupError(null);
    setLookupLoading(false);
    setLookupSource('ban');
    setClickPoint({ lat: street.lat, lng: street.lng });
    setSelectedStreet(street);
    requestFocus({ lat: street.lat, lng: street.lng }, 14);
    loadGeometryForStreet(street, 16);
  };

  // Clicking on the real Google Map
  const handleMapClick = useCallback(
    async (latLng: LatLngLiteral) => {
      // Quiz locate mode
      if (activeTab === 'quiz' && quizMode === 'locate' && quizQuestion && !quizResult) {
        if (evaluatingGuess) return;
        setEvaluatingGuess(true);
        const { street: matched } = await reverseLookupStreet(latLng, STREET_CATALOG);
        const evaluation = evaluateLocateGuess(
          quizQuestion.target,
          latLng,
          matched?.name ?? null
        );
        const newResult: QuizResult = {
          question: quizQuestion,
          isCorrect: evaluation.isCorrect,
          isClose: evaluation.isClose,
          guessPoint: latLng,
          distanceMeters: evaluation.distanceMeters,
          matchedStreetName: matched?.name ?? null,
        };
        setQuizResult(newResult);
        setEvaluatingGuess(false);
        setProgress((prev) => recordQuizOutcome(prev, quizQuestion.target, evaluation.isCorrect));
        if (evaluation.isCorrect && quizFormat === 'sprint5') {
          setSprintScore((sc) => sc + 1);
        }
        setQuizStreak((prev) => {
          const next = evaluation.isCorrect ? prev + 1 : 0;
          if (evaluation.isCorrect) playCorrectSound(soundEnabled, next);
          else playWrongSound(soundEnabled);
          setQuizStats((s) => ({
            bestStreak: Math.max(s.bestStreak, next),
            totalAnswered: s.totalAnswered + 1,
            totalCorrect: s.totalCorrect + (evaluation.isCorrect ? 1 : 0),
          }));
          return next;
        });
        setMobileSheetExpanded(true);
        return;
      }

      // Explore mode click -> identify exact street name via free BAN API
      if (activeTab === 'quiz') return;

      setMobileSheetExpanded(true);
      setLookupLoading(true);
      setLookupError(null);
      setClickPoint(latLng);

      const { street, source } = await reverseLookupStreet(latLng, STREET_CATALOG);
      setLookupLoading(false);
      setLookupSource(source);

      if (!street || (typeof street.distance === 'number' && street.distance > 120)) {
        setSelectedStreet(null);
        setSelectedGeometry(null);
        setLookupError('Aucune rue trouvée à cet endroit précis. Cliquez directement sur une route.');
        return;
      }

      playRevealSound(soundEnabled);
      setSelectedStreet(street);
      loadGeometryForStreet(street);
    },
    [
      activeTab,
      quizMode,
      quizQuestion,
      quizResult,
      evaluatingGuess,
      loadGeometryForStreet,
      soundEnabled,
      quizFormat,
    ]
  );

  // Answering a multiple-choice quiz question
  const handleAnswerOption = (option: StreetRecord) => {
    if (!quizQuestion || quizResult) return;
    const isCorrect = option.id === quizQuestion.target.id;
    setQuizResult({
      question: quizQuestion,
      isCorrect,
      selectedId: option.id,
    });
    setProgress((prev) => recordQuizOutcome(prev, quizQuestion.target, isCorrect));
    if (isCorrect && quizFormat === 'sprint5') {
      setSprintScore((sc) => sc + 1);
    }
    setQuizStreak((prev) => {
      const next = isCorrect ? prev + 1 : 0;
      if (isCorrect) playCorrectSound(soundEnabled, next);
      else playWrongSound(soundEnabled);
      setQuizStats((s) => ({
        bestStreak: Math.max(s.bestStreak, next),
        totalAnswered: s.totalAnswered + 1,
        totalCorrect: s.totalCorrect + (isCorrect ? 1 : 0),
      }));
      return next;
    });
  };

  const handleSetMastery = (street: StreetRecord, status: MasteryStatus) => {
    setProgress((prev) => upsertMasteryStatus(prev, street, status));
  };

  const handleClearStreet = () => {
    setSelectedStreet(null);
    setSelectedGeometry(null);
    setClickPoint(null);
    setLookupError(null);
    setLookupSource(null);
  };

  const handleRecenter = () => {
    requestFocus(LE_HAVRE_CENTER, LE_HAVRE_CITY_OVERVIEW_ZOOM);
  };

  const handleFocusWholeStreet = (street: StreetRecord) => {
    const bounds =
      selectedGeometry && selectedGeometry.paths.length > 0
        ? getPathsBounds(selectedGeometry.paths)
        : null;
    if (bounds) {
      requestFitBounds({ lat: street.lat, lng: street.lng }, bounds, 16);
    } else {
      requestFocus({ lat: street.lat, lng: street.lng }, 15);
    }
  };

  const isPendingQuizTarget =
    !!quizQuestion &&
    !quizResult &&
    !!selectedStreet &&
    selectedStreet.id === quizQuestion.target.id;

  const showTargetPin =
    activeTab === 'quiz'
      ? quizMode === 'identify'
        ? !!quizQuestion
        : !!quizResult
      : isPendingQuizTarget && quizMode === 'locate'
      ? false
      : !!selectedStreet || !!clickPoint;

  const showPinAsMystery = isPendingQuizTarget && quizMode === 'identify';

  const guessPoint = activeTab === 'quiz' && quizMode === 'locate' ? quizResult?.guessPoint ?? null : null;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#f4f1ea]">
      {/* Main full-viewport map area (100% free OpenStreetMap vector map) */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        <HavreMapCanvas
          hideLabels={hideLabels}
          mapLayer={mapLayer}
          selectedStreet={selectedStreet}
          selectedGeometry={selectedGeometry}
          clickPoint={clickPoint}
          guessPoint={guessPoint}
          showPinAsMystery={showPinAsMystery}
          showTargetPin={showTargetPin}
          focusTarget={focusTarget}
          isLocateWaiting={activeTab === 'quiz' && quizMode === 'locate' && !quizResult}
          panelOpen={panelOpen}
          onMapClick={handleMapClick}
        />

        {/* Top-right compact map controls (Desktop row / Mobile right edge below header) */}
        <div className="pointer-events-none absolute right-3 top-16 z-20 flex flex-col items-end gap-2 md:right-4 md:top-4 md:flex-row">
          <button
            type="button"
            onClick={() => setHideLabels((prev) => !prev)}
            aria-pressed={hideLabels}
            className={`pointer-events-auto hidden min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold shadow-[0_8px_24px_-6px_rgba(12,29,58,0.2)] backdrop-blur-xl transition-all active:scale-[0.98] whitespace-nowrap md:flex ${
              hideLabels
                ? 'border-[#b31814] bg-gradient-to-r from-[#b31814] to-[#dc2626] text-white hover:from-[#8f120f] hover:to-[#b31814]'
                : 'border-white/80 bg-white/92 text-slate-800 ring-1 ring-slate-900/5 hover:bg-white'
            }`}
          >
            {hideLabels ? <Eye className="h-4 w-4 shrink-0" /> : <EyeOff className="h-4 w-4 shrink-0" />}
            <span>{hideLabels ? 'Afficher les noms' : 'Masquer les noms'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMapLayer((prev) => (prev === 'roadmap' ? 'hybrid' : 'roadmap'))}
            aria-label={mapLayer === 'roadmap' ? 'Passer en vue satellite' : 'Passer en vue plan'}
            className="pointer-events-auto flex h-[42px] min-w-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/80 bg-white/92 px-2.5 text-xs font-semibold text-slate-800 shadow-[0_8px_24px_-6px_rgba(12,29,58,0.18)] ring-1 ring-slate-900/5 backdrop-blur-xl transition-all hover:bg-white active:scale-[0.98] whitespace-nowrap md:px-3"
          >
            <Layers className="h-4 w-4 shrink-0 text-[#0c1d3a]" />
            <span className="hidden md:inline">{mapLayer === 'roadmap' ? 'Satellite' : 'Plan'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            aria-label={soundEnabled ? 'Couper le son' : 'Activer le son'}
            aria-pressed={!soundEnabled}
            className="pointer-events-auto flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-white/80 bg-white/92 text-slate-800 shadow-[0_8px_24px_-6px_rgba(12,29,58,0.18)] ring-1 ring-slate-900/5 backdrop-blur-xl transition-all hover:bg-white active:scale-[0.98]"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4 text-[#0c1d3a]" /> : <VolumeX className="h-4 w-4 text-slate-400" />}
          </button>

          <button
            type="button"
            onClick={handleRecenter}
            aria-label="Recentrer sur Le Havre"
            className="pointer-events-auto flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-white/80 bg-white/92 text-slate-800 shadow-[0_8px_24px_-6px_rgba(12,29,58,0.18)] ring-1 ring-slate-900/5 backdrop-blur-xl transition-all hover:bg-white active:scale-[0.98]"
          >
            <Compass className="h-4 w-4 text-[#0c1d3a]" />
          </button>
        </div>

        {/* Mobile single-row compact top bar (zero overlap on 360px-430px screens) */}
        <div className="pointer-events-none absolute left-3 right-3 top-3 z-20 flex items-center justify-between gap-2 md:hidden">
          <div className="pointer-events-auto flex min-h-[42px] min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white/95 px-3 shadow-sm backdrop-blur-md">
            <img src="/icon.svg" alt="Rues du Havre" className="h-6 w-6 shrink-0 rounded-md" />
            <span className="font-display truncate text-sm font-bold text-slate-900">
              Rues du Havre
            </span>
          </div>
          <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setHideLabels((prev) => !prev)}
              aria-pressed={hideLabels}
              className={`flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold shadow-sm backdrop-blur-md transition-colors whitespace-nowrap ${
                hideLabels
                  ? 'border-[#b31814] bg-[#b31814] text-white'
                  : 'border-slate-200 bg-white/95 text-slate-800'
              }`}
            >
              {hideLabels ? <Eye className="h-4 w-4 shrink-0" /> : <EyeOff className="h-4 w-4 shrink-0" />}
              <span>{hideLabels ? 'Noms' : 'Muette'}</span>
            </button>
            <button
              type="button"
              onClick={() => setInstallModalOpen(true)}
              aria-label="Installer ou partager l'application"
              className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[#b31814] text-white shadow-sm hover:bg-[#8f120f]"
            >
              <Download className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Desktop collapsible left floating panel */}
        <aside className="pointer-events-none absolute bottom-4 left-4 top-4 z-20 hidden flex-col justify-between md:flex">
          {!panelOpen ? (
            <>
              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPanelOpen(true)}
                  aria-label="Afficher le panneau Rues du Havre"
                  className="flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-white/95 px-3.5 text-xs font-semibold text-slate-900 shadow-lg backdrop-blur-md transition-colors hover:bg-white whitespace-nowrap"
                >
                  <img
                    src="/icon.svg"
                    alt=""
                    className="h-5 w-5 shrink-0 rounded"
                  />
                  <span>Afficher le menu</span>
                  <PanelLeftOpen className="h-4 w-4 text-[#b31814]" />
                </button>
              </div>

              {((!isPendingQuizTarget && selectedStreet) || lookupLoading || lookupError) && (
                <div className="pointer-events-auto w-[340px] shadow-xl">
                  <StreetPlaqueCard
                    street={isPendingQuizTarget ? null : selectedStreet}
                    loading={lookupLoading}
                    loadingGeometry={geometryLoading}
                    streetLengthMeters={streetLengthMeters}
                    status={
                      !isPendingQuizTarget && selectedStreet
                        ? progress[selectedStreet.id]?.status
                        : undefined
                    }
                    source={lookupSource}
                    errorMessage={lookupError}
                    onSetStatus={handleSetMastery}
                    onCenterStreet={handleFocusWholeStreet}
                    onShowWholeCity={handleRecenter}
                    onClear={handleClearStreet}
                  />
                </div>
              )}
            </>
          ) : (
            <div className="pointer-events-auto flex max-h-full w-[388px] flex-col overflow-hidden rounded-3xl border border-white/80 bg-white/92 shadow-[0_24px_60px_-16px_rgba(12,29,58,0.28)] ring-1 ring-slate-900/5 backdrop-blur-xl">
              {/* Brand header with live firefighter rank badge */}
              <div className="flex items-center justify-between gap-2 border-b border-slate-200/60 bg-gradient-to-r from-white via-slate-50/80 to-red-50/30 px-4 py-3.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#dc2626] to-[#991b1b] p-1 shadow-md shadow-red-900/20">
                    <img
                      src="/icon.svg"
                      alt="Rues du Havre"
                      className="h-full w-full rounded-lg"
                    />
                  </div>
                  <div className="min-w-0">
                    <h1 className="font-display truncate text-base font-bold leading-tight tracking-tight text-[#0c1d3a]">
                      Rues du Havre
                    </h1>
                    <p className="truncate text-[11px] font-medium text-slate-500">
                      {liveRank.title} · <span className="font-mono-nums text-[#b31814]">{liveRank.xp} XP</span>
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setInstallModalOpen(true)}
                    className="flex min-h-[36px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#b31814] to-[#dc2626] px-3 text-xs font-semibold text-white shadow-sm shadow-red-900/20 transition-all hover:from-[#8f120f] hover:to-[#b31814] active:scale-[0.98] whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Installer
                  </button>
                  <button
                    type="button"
                    onClick={() => setPanelOpen(false)}
                    aria-label="Masquer le panneau latéral"
                    className="flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
                  >
                    <PanelLeftClose className="h-3.5 w-3.5" />
                    Masquer
                  </button>
                </div>
              </div>

              {/* Primary mode tabs */}
              <nav
                aria-label="Navigation principale"
                className="grid grid-cols-3 gap-1 border-b border-slate-200/50 bg-slate-100/70 p-1.5"
              >
                <button
                  type="button"
                  onClick={() => handleTabChange('map')}
                  className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                    activeTab === 'map'
                      ? 'bg-white text-[#0c1d3a] shadow-sm ring-1 ring-slate-900/5'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <MapIcon className={`h-3.5 w-3.5 ${activeTab === 'map' ? 'text-[#b31814]' : ''}`} />
                  Carte
                </button>
                <button
                  type="button"
                  onClick={() => handleTabChange('quiz')}
                  className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                    activeTab === 'quiz'
                      ? 'bg-white text-[#0c1d3a] shadow-sm ring-1 ring-slate-900/5'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <GraduationCap className={`h-3.5 w-3.5 ${activeTab === 'quiz' ? 'text-[#b31814]' : ''}`} />
                  Quiz
                </button>
                <button
                  type="button"
                  onClick={() => handleTabChange('list')}
                  className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                    activeTab === 'list'
                      ? 'bg-white text-[#0c1d3a] shadow-sm ring-1 ring-slate-900/5'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <BookOpen className={`h-3.5 w-3.5 ${activeTab === 'list' ? 'text-[#b31814]' : ''}`} />
                  Rues
                </button>
              </nav>

              {/* Panel body */}
              <div className="panel-scroll min-h-0 flex-1 overflow-y-auto p-4">
                {activeTab === 'map' && (
                  <div className="space-y-3.5">
                    <StreetSearchBox
                      catalog={STREET_CATALOG}
                      onSelect={handleSelectCatalogStreet}
                    />
                    <StreetPlaqueCard
                      street={isPendingQuizTarget ? null : selectedStreet}
                      loading={lookupLoading}
                      loadingGeometry={geometryLoading}
                      streetLengthMeters={streetLengthMeters}
                      status={
                        !isPendingQuizTarget && selectedStreet
                          ? progress[selectedStreet.id]?.status
                          : undefined
                      }
                      source={lookupSource}
                      errorMessage={lookupError}
                      onSetStatus={handleSetMastery}
                      onCenterStreet={handleFocusWholeStreet}
                      onShowWholeCity={handleRecenter}
                      onClear={handleClearStreet}
                    />
                  </div>
                )}

                {activeTab === 'quiz' && (
                  <QuizPanel
                    mode={quizMode}
                    format={quizFormat}
                    sector={quizSector}
                    question={quizQuestion}
                    result={quizResult}
                    streak={quizStreak}
                    bestStreak={quizStats.bestStreak}
                    totalAnswered={quizStats.totalAnswered}
                    totalCorrect={quizStats.totalCorrect}
                    poolCount={quizPool.length}
                    evaluatingGuess={evaluatingGuess}
                    sprintStep={sprintStep}
                    sprintScore={sprintScore}
                    sprintSummary={sprintSummary}
                    onModeChange={(nextMode) => {
                      setQuizMode(nextMode);
                      if (quizFormat === 'sprint5') startSprint(nextMode, quizSector);
                      else startNextQuizQuestion(nextMode, quizSector, null);
                    }}
                    onFormatChange={(nextFormat) => {
                      setQuizFormat(nextFormat);
                      setSprintSummary(null);
                      if (nextFormat === 'sprint5') startSprint(quizMode, quizSector);
                      else startNextQuizQuestion(quizMode, quizSector, null);
                    }}
                    onSectorChange={(nextSector) => {
                      setQuizSector(nextSector);
                      if (quizFormat === 'sprint5') startSprint(quizMode, nextSector);
                      else startNextQuizQuestion(quizMode, nextSector, null);
                    }}
                    onAnswerOption={handleAnswerOption}
                    onNextQuestion={handleAdvanceQuiz}
                    onRestartSprint={() => startSprint(quizMode, quizSector)}
                    onSwitchToExplore={() => handleTabChange('map')}
                  />
                )}

                {activeTab === 'list' && (
                  <div className="h-[540px]">
                    <StreetsListPanel
                      catalog={STREET_CATALOG}
                      progress={progress}
                      totalCorrect={quizStats.totalCorrect}
                      onSelectStreet={handleSelectCatalogStreet}
                      onResetProgress={() => {
                        setProgress({});
                        setQuizStreak(0);
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Subtle attribution footer */}
              <div className="border-t border-slate-100 px-4 py-2 text-[11px] text-slate-400">
                771 rues officielles · OpenStreetMap & BAN · Usage pédagogique
              </div>
            </div>
          )}
        </aside>

        {/* Mobile collapsible bottom sheet */}
        <section
          aria-label="Fiche et contrôles"
          className={`fixed bottom-16 left-0 right-0 z-20 rounded-t-3xl border-t border-white/80 bg-white/94 shadow-[0_-12px_36px_-10px_rgba(12,29,58,0.2)] ring-1 ring-slate-900/5 backdrop-blur-xl transition-transform duration-200 md:hidden ${
            mobileSheetExpanded ? 'translate-y-0' : 'translate-y-[calc(100%-44px)]'
          }`}
        >
          <button
            type="button"
            onClick={() => setMobileSheetExpanded((prev) => !prev)}
            aria-expanded={mobileSheetExpanded}
            aria-label={mobileSheetExpanded ? 'Réduire le panneau' : 'Afficher le panneau'}
            className="flex h-11 w-full flex-col items-center justify-center gap-1"
          >
            <span className="h-1 w-10 rounded-full bg-slate-300" />
            <span className="text-[11px] font-medium text-slate-500">
              {activeTab === 'map'
                ? selectedStreet && !isPendingQuizTarget
                  ? selectedStreet.name
                  : 'Rechercher ou cliquer une rue'
                : activeTab === 'quiz'
                ? quizMode === 'locate' && quizQuestion
                  ? `Trouver : ${quizQuestion.target.name}`
                  : 'Quiz sur carte muette'
                : 'Carnet des rues'}
            </span>
          </button>

          <div className="panel-scroll max-h-[50vh] overflow-y-auto px-4 pb-4">
            {activeTab === 'map' && (
              <div className="space-y-3">
                <StreetSearchBox
                  catalog={STREET_CATALOG}
                  onSelect={handleSelectCatalogStreet}
                />
                <StreetPlaqueCard
                  street={isPendingQuizTarget ? null : selectedStreet}
                  loading={lookupLoading}
                  loadingGeometry={geometryLoading}
                  streetLengthMeters={streetLengthMeters}
                  status={
                    !isPendingQuizTarget && selectedStreet
                      ? progress[selectedStreet.id]?.status
                      : undefined
                  }
                  source={lookupSource}
                  errorMessage={lookupError}
                  onSetStatus={handleSetMastery}
                  onCenterStreet={(s) => {
                    handleFocusWholeStreet(s);
                    setMobileSheetExpanded(false);
                  }}
                  onShowWholeCity={() => {
                    handleRecenter();
                    setMobileSheetExpanded(false);
                  }}
                  onClear={handleClearStreet}
                />
              </div>
            )}

            {activeTab === 'quiz' && (
              <QuizPanel
                mode={quizMode}
                format={quizFormat}
                sector={quizSector}
                question={quizQuestion}
                result={quizResult}
                streak={quizStreak}
                bestStreak={quizStats.bestStreak}
                totalAnswered={quizStats.totalAnswered}
                totalCorrect={quizStats.totalCorrect}
                poolCount={quizPool.length}
                evaluatingGuess={evaluatingGuess}
                sprintStep={sprintStep}
                sprintScore={sprintScore}
                sprintSummary={sprintSummary}
                onModeChange={(nextMode) => {
                  setQuizMode(nextMode);
                  if (quizFormat === 'sprint5') startSprint(nextMode, quizSector);
                  else startNextQuizQuestion(nextMode, quizSector, null);
                }}
                onFormatChange={(nextFormat) => {
                  setQuizFormat(nextFormat);
                  setSprintSummary(null);
                  if (nextFormat === 'sprint5') startSprint(quizMode, quizSector);
                  else startNextQuizQuestion(quizMode, quizSector, null);
                }}
                onSectorChange={(nextSector) => {
                  setQuizSector(nextSector);
                  if (quizFormat === 'sprint5') startSprint(quizMode, nextSector);
                  else startNextQuizQuestion(quizMode, nextSector, null);
                }}
                onAnswerOption={handleAnswerOption}
                onNextQuestion={handleAdvanceQuiz}
                onRestartSprint={() => startSprint(quizMode, quizSector)}
                onSwitchToExplore={() => handleTabChange('map')}
              />
            )}

            {activeTab === 'list' && (
              <div className="h-[44vh]">
                <StreetsListPanel
                  catalog={STREET_CATALOG}
                  progress={progress}
                  totalCorrect={quizStats.totalCorrect}
                  onSelectStreet={handleSelectCatalogStreet}
                  onResetProgress={() => {
                    setProgress({});
                    setQuizStreak(0);
                  }}
                />
              </div>
            )}
          </div>
        </section>

        {/* Mobile bottom thumb-zone tab bar */}
        <nav
          aria-label="Navigation mobile"
          className="fixed bottom-0 left-0 right-0 z-30 grid h-16 grid-cols-3 border-t border-slate-200 bg-white/95 pb-safe backdrop-blur-md md:hidden"
        >
          <button
            type="button"
            onClick={() => handleTabChange('map')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              activeTab === 'map' ? 'text-[#b31814]' : 'text-slate-500'
            }`}
          >
            <MapIcon className="h-5 w-5" />
            <span>Carte</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('quiz')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              activeTab === 'quiz' ? 'text-[#b31814]' : 'text-slate-500'
            }`}
          >
            <GraduationCap className="h-5 w-5" />
            <span>Quiz</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('list')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              activeTab === 'list' ? 'text-[#b31814]' : 'text-slate-500'
            }`}
          >
            <BookOpen className="h-5 w-5" />
            <span>Rues</span>
          </button>
        </nav>
      </main>

      <OfflineIndicator />
      <InstallShareModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
      />
    </div>
  );
}
