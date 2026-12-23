import React from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Crosshair,
  Flame,
  MapPin,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type {
  QuizMode,
  QuizQuestion,
  QuizResult,
  SectorFilter,
  StreetRecord,
} from '../types/streets';
import {
  formatDistance,
  getSectorLabel,
  SECTOR_OPTIONS,
} from '../utils/streetLogic';

export type QuizFormat = 'free' | 'sprint5';

export interface SprintSummary {
  score: number;
  total: number;
  elapsedSec: number;
}

interface QuizPanelProps {
  mode: QuizMode;
  format: QuizFormat;
  sector: SectorFilter;
  question: QuizQuestion | null;
  result: QuizResult | null;
  streak: number;
  bestStreak: number;
  totalAnswered: number;
  totalCorrect: number;
  poolCount: number;
  evaluatingGuess: boolean;
  sprintStep: number;
  sprintScore: number;
  sprintSummary: SprintSummary | null;
  onModeChange: (mode: QuizMode) => void;
  onFormatChange: (format: QuizFormat) => void;
  onSectorChange: (sector: SectorFilter) => void;
  onAnswerOption: (option: StreetRecord) => void;
  onNextQuestion: () => void;
  onRestartSprint: () => void;
  onSwitchToExplore: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const QuizPanel: React.FC<QuizPanelProps> = ({
  mode,
  format,
  sector,
  question,
  result,
  streak,
  bestStreak,
  totalAnswered,
  totalCorrect,
  poolCount,
  evaluatingGuess,
  sprintStep,
  sprintScore,
  sprintSummary,
  onModeChange,
  onFormatChange,
  onSectorChange,
  onAnswerOption,
  onNextQuestion,
  onRestartSprint,
  onSwitchToExplore,
}) => {
  const accuracy =
    totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0;

  return (
    <div className="space-y-3.5">
      {/* Mode segmented switch */}
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => onModeChange('identify')}
          className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
            mode === 'identify'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <MapPin className="h-3.5 w-3.5 shrink-0" />
          Nommer la rue
        </button>
        <button
          type="button"
          onClick={() => onModeChange('locate')}
          className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
            mode === 'locate'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Crosshair className="h-3.5 w-3.5 shrink-0" />
          Trouver sur carte
        </button>
      </div>

      {/* Format switch + sector dropdown */}
      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <div>
          <label
            htmlFor="quiz-sector-select"
            className="block text-xs font-medium text-slate-600"
          >
            Secteur
          </label>
          <select
            id="quiz-sector-select"
            value={sector}
            onChange={(e) => onSectorChange(e.target.value as SectorFilter)}
            className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-white pl-3 pr-7 text-xs font-medium text-slate-900 focus:border-[#b31814] focus:outline-none focus:ring-2 focus:ring-red-100"
          >
            {SECTOR_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => onFormatChange('free')}
            className={`min-h-[32px] rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
              format === 'free'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Libre
          </button>
          <button
            type="button"
            onClick={() => onFormatChange('sprint5')}
            className={`min-h-[32px] rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
              format === 'sprint5'
                ? 'bg-[#b31814] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Défi 5
          </button>
        </div>
      </div>

      {/* Sprint progress bar */}
      {format === 'sprint5' && !sprintSummary && (
        <div className="space-y-1.5 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3 py-2.5">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>
              Rue <strong className="font-mono-nums text-slate-900">{sprintStep} / 5</strong>
            </span>
            <span>
              Score <strong className="font-mono-nums text-[#b31814]">{sprintScore}</strong>
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/90">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#b31814] via-[#dc2626] to-[#f59e0b] transition-all duration-300"
              style={{ width: `${Math.min(100, (sprintStep / 5) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Compact tabular stats strip */}
      <div className="flex items-center gap-3 border-y border-slate-100 py-2 text-xs text-slate-600">
        <span className="flex items-center gap-1">
          {streak >= 2 && <Flame className="h-3.5 w-3.5 text-[#ea580c]" />}
          Série <strong className="font-mono-nums text-slate-900">{streak}</strong>
        </span>
        <span aria-hidden="true" className="text-slate-300">·</span>
        <span>
          Record <strong className="font-mono-nums text-slate-900">{bestStreak}</strong>
        </span>
        <span aria-hidden="true" className="text-slate-300">·</span>
        <span>
          Réussite{' '}
          <strong className="font-mono-nums text-slate-900">
            {totalAnswered > 0 ? `${accuracy}%` : '—'}
          </strong>
        </span>
      </div>

      {/* Sprint completed summary card */}
      {sprintSummary ? (
        <div
          className="animate-sheet-rise rounded-2xl border border-amber-200/70 bg-gradient-to-br from-white via-amber-50/30 to-red-50/40 p-5 text-center shadow-sm"
          data-testid="sprint-summary-card"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#dc2626] to-[#d97706] text-white shadow-lg shadow-red-900/20">
            <Award className="h-6 w-6" />
          </div>
          <h3 className="mt-3 font-display text-lg font-bold text-slate-900">
            {sprintSummary.score === sprintSummary.total
              ? 'Sans faute !'
              : sprintSummary.score >= 3
              ? 'Belle série !'
              : 'Bon entraînement !'}
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            <strong className="font-mono-nums text-base text-[#0c1d3a]">
              {sprintSummary.score} / {sprintSummary.total}
            </strong>{' '}
            ·{' '}
            <span className="font-mono-nums">{formatDuration(sprintSummary.elapsedSec)}</span>
          </p>
          <button
            type="button"
            onClick={onRestartSprint}
            className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#b31814] to-[#dc2626] px-4 py-2 text-xs font-semibold text-white shadow-md shadow-red-900/20 transition-all hover:from-[#8f120f] hover:to-[#b31814] active:scale-[0.98]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Refaire un défi de 5 rues
          </button>
        </div>
      ) : poolCount === 0 || !question ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-sm text-slate-600">
          <p className="font-semibold text-slate-900">Aucune rue à revoir dans ce secteur</p>
          <p className="mt-1 leading-relaxed">
            Explorez la carte pour marquer des rues « À revoir », ou sélectionnez un autre
            secteur ci-dessus.
          </p>
          <button
            type="button"
            onClick={onSwitchToExplore}
            className="mt-3 min-h-[40px] rounded-xl bg-gradient-to-r from-[#b31814] to-[#dc2626] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:from-[#8f120f]"
          >
            Explorer la carte
          </button>
        </div>
      ) : mode === 'identify' ? (
        <div className="space-y-2.5" data-testid="quiz-identify-card">
          <p className="text-sm font-semibold text-slate-900">
            Quelle est la rue indiquée par le repère rouge ?
          </p>
          <div className="space-y-2">
            {question.options.map((opt, idx) => {
              const letter = String.fromCharCode(65 + idx);
              const isSelected = result?.selectedId === opt.id;
              const isTarget = opt.id === question.target.id;
              let btnClass =
                'border-slate-200 bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-400 hover:bg-slate-50 active:scale-[0.99]';
              let badgeClass = 'bg-slate-100 text-slate-600';
              if (result) {
                if (isTarget) {
                  btnClass = 'border-emerald-600 bg-gradient-to-r from-emerald-50 to-teal-50/60 text-emerald-950 shadow-xs';
                  badgeClass = 'bg-emerald-600 text-white';
                } else if (isSelected) {
                  btnClass = 'border-[#b31814] bg-gradient-to-r from-red-50 to-rose-50/60 text-red-950';
                  badgeClass = 'bg-[#b31814] text-white';
                } else {
                  btnClass = 'border-slate-100 bg-slate-50 text-slate-400';
                  badgeClass = 'bg-slate-100 text-slate-300';
                }
              }

              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!!result}
                  onClick={() => onAnswerOption(opt)}
                  className={`flex min-h-[48px] w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left text-sm font-medium transition-all ${btnClass}`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono-nums text-[11px] font-bold transition-colors ${badgeClass}`}
                    >
                      {letter}
                    </span>
                    <span className="truncate">{opt.name}</span>
                  </span>
                  {result && isTarget && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                  )}
                  {result && isSelected && !isTarget && (
                    <XCircle className="h-4 w-4 shrink-0 text-[#b31814]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-2.5" data-testid="quiz-locate-card">
          <div className="overflow-hidden rounded-2xl bg-gradient-to-br from-[#0c1d3a] via-[#10264c] to-[#17325e] p-2 text-white shadow-md">
            <div className="rounded-xl border border-white/20 px-3.5 py-3">
              <p className="text-[11px] font-medium text-sky-200/90">
                Cliquez sur cette rue sur la carte
              </p>
              <p className="mt-1 font-display text-lg font-bold leading-snug">
                {question.target.name}
              </p>
              <p className="mt-1 text-xs text-slate-300">
                <span className="font-semibold text-white">Le Havre</span> ·{' '}
                <span className="font-mono-nums text-sky-200">{question.target.postcode}</span> ·{' '}
                {question.target.quartier || getSectorLabel(question.target.postcode)}
              </p>
            </div>
          </div>
          {!result && (
            <p className="text-xs text-slate-500">
              {evaluatingGuess
                ? 'Vérification de votre clic…'
                : 'Aidez-vous des villes et quartiers visibles pour retrouver cette rue.'}
            </p>
          )}
        </div>
      )}

      {/* Result feedback */}
      {result && !sprintSummary && (
        <div
          className={`animate-sheet-rise rounded-2xl border p-3.5 text-sm shadow-xs ${
            result.isCorrect
              ? 'border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-50/70 text-emerald-950'
              : result.isClose
              ? 'border-amber-200 bg-gradient-to-br from-amber-50 to-orange-50/60 text-amber-950'
              : 'border-red-200 bg-gradient-to-br from-red-50 to-rose-50/60 text-red-950'
          }`}
          data-testid="quiz-feedback"
        >
          <p className="font-bold">
            {result.isCorrect
              ? streak >= 3
                ? `En feu ! Série de ${streak}`
                : 'Exact, bien vu !'
              : result.isClose
              ? 'Presque — vous êtes tout près.'
              : `À revoir : ${result.question.target.name}`}
          </p>
          {typeof result.distanceMeters === 'number' && (
            <p className="mt-1 text-xs">
              Distance :{' '}
              <span className="font-mono-nums font-semibold">
                {formatDistance(result.distanceMeters)}
              </span>
              {result.matchedStreetName && !result.isCorrect
                ? ` · Vous avez cliqué ${result.matchedStreetName}`
                : ''}
            </p>
          )}
          <button
            type="button"
            onClick={onNextQuestion}
            className="mt-3 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#0c1d3a] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:bg-[#17325e] active:scale-[0.98]"
          >
            {format === 'sprint5' && sprintStep >= 5
              ? 'Voir mon résultat'
              : 'Question suivante'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
};
