import React, { useMemo, useState } from 'react';
import { ChevronRight, RotateCcw, Search, Shield } from 'lucide-react';
import type { MasteryStatus, ProgressMap, StreetRecord } from '../types/streets';
import {
  computeProgressStats,
  computeTrainingRank,
  getMasteryLabel,
  searchStreets,
} from '../utils/streetLogic';

interface StreetsListPanelProps {
  catalog: StreetRecord[];
  progress: ProgressMap;
  totalCorrect: number;
  onSelectStreet: (street: StreetRecord) => void;
  onResetProgress: () => void;
}

export const StreetsListPanel: React.FC<StreetsListPanelProps> = ({
  catalog,
  progress,
  totalCorrect,
  onSelectStreet,
  onResetProgress,
}) => {
  const [scope, setScope] = useState<'saved' | 'all'>('saved');
  const [query, setQuery] = useState('');
  const [postcode, setPostcode] = useState('all');
  const [confirmReset, setConfirmReset] = useState(false);

  const stats = useMemo(
    () => computeProgressStats(catalog, progress),
    [catalog, progress]
  );

  const rank = useMemo(
    () => computeTrainingRank(stats.mastered, totalCorrect),
    [stats.mastered, totalCorrect]
  );

  const rows = useMemo(() => {
    if (scope === 'saved') {
      const savedStreets = Object.values(progress)
        .sort((a, b) => b.lastReviewedAt.localeCompare(a.lastReviewedAt))
        .map((e) => e.street);
      return searchStreets(savedStreets, query, postcode, 120);
    }
    return searchStreets(catalog, query, postcode, 100);
  }, [scope, progress, catalog, query, postcode]);

  const statusTextClass = (status: MasteryStatus | undefined) => {
    if (status === 'mastered') return 'text-emerald-700';
    if (status === 'learning') return 'text-slate-700';
    if (status === 'to_review') return 'text-amber-700';
    return 'text-slate-400';
  };

  const statusDotClass = (status: MasteryStatus | undefined) => {
    if (status === 'mastered') return 'bg-emerald-500';
    if (status === 'learning') return 'bg-[#0c1d3a]';
    if (status === 'to_review') return 'bg-amber-500';
    return 'bg-slate-300';
  };

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Elevated firefighter rank & XP summary card */}
      <div className="overflow-hidden rounded-2xl bg-gradient-to-br from-[#0c1d3a] via-[#10264c] to-[#17325e] p-3.5 text-white shadow-md">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#dc2626] to-[#f59e0b] text-white shadow-sm">
              <Shield className="h-4 w-4" />
            </div>
            <span className="font-display text-sm font-bold tracking-tight text-white">
              {rank.title}
            </span>
          </div>
          <span className="font-mono-nums text-xs font-medium text-sky-200">
            {rank.xp} XP{rank.nextXp ? ` / ${rank.nextXp}` : ''}
          </span>
        </div>
        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/15">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#ef4444] via-[#f97316] to-[#fbbf24] transition-all duration-300"
            style={{ width: `${Math.max(rank.xp > 0 ? 5 : 0, rank.progressPct)}%` }}
          />
        </div>
        <div className="mt-2.5 flex items-center gap-2 text-[11px] text-slate-300">
          <span className="font-mono-nums font-semibold text-emerald-300">
            {stats.mastered} maîtrisées
          </span>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span className="font-mono-nums">{stats.learning} en cours</span>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span className="font-mono-nums text-amber-300">{stats.toReview} à revoir</span>
        </div>
      </div>

      {/* Scope toggle */}
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setScope('saved')}
          className={`min-h-[36px] rounded-md px-2 text-xs font-medium whitespace-nowrap transition-colors ${
            scope === 'saved'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Mes rues ({stats.discovered})
        </button>
        <button
          type="button"
          onClick={() => setScope('all')}
          className={`min-h-[36px] rounded-md px-2 text-xs font-medium whitespace-nowrap transition-colors ${
            scope === 'all'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Annuaire ({stats.totalCatalog})
        </button>
      </div>

      {/* Search + Postcode filter */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrer une rue…"
            aria-label="Filtrer une rue du Havre"
            className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#b31814] focus:outline-none focus:ring-2 focus:ring-red-100"
          />
        </div>
        <select
          value={postcode}
          onChange={(e) => setPostcode(e.target.value)}
          aria-label="Filtrer par code postal"
          className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-[#b31814] focus:outline-none"
        >
          <option value="all">Tous</option>
          <option value="76600">76600</option>
          <option value="76610">76610</option>
          <option value="76620">76620</option>
        </select>
      </div>

      {/* Rows */}
      <div className="panel-scroll min-h-0 flex-1 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {rows.length === 0 ? (
          <div className="p-4 text-center text-sm text-slate-500">
            {scope === 'saved' && stats.discovered === 0
              ? 'Aucune rue enregistrée pour le moment. Cliquez sur une rue sur la carte pour l’ajouter.'
              : 'Aucune rue ne correspond à votre recherche.'}
          </div>
        ) : (
          rows.map((street) => {
            const entry = progress[street.id];
            return (
              <button
                key={street.id}
                type="button"
                onClick={() => onSelectStreet(street)}
                className="flex min-h-[54px] w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${statusDotClass(entry?.status)}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {street.name}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                      <span className="font-mono-nums">{street.postcode}</span>
                      {entry && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className={`font-medium ${statusTextClass(entry.status)}`}>
                            {getMasteryLabel(entry.status)}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            );
          })
        )}
      </div>

      {/* Safe in-app reset */}
      {stats.discovered > 0 && (
        <div>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="flex min-h-[38px] items-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-[#b31814]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Réinitialiser ma progression
            </button>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
              <span>Effacer les rues suivies ?</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="font-medium text-slate-700 hover:underline"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResetProgress();
                    setConfirmReset(false);
                  }}
                  className="rounded bg-[#b31814] px-2.5 py-1 font-medium text-white hover:bg-[#8f120f]"
                >
                  Confirmer
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
