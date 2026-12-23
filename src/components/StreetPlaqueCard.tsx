import React from 'react';
import {
  CheckCircle2,
  Compass,
  RotateCcw,
  Clock,
  X,
  Loader2,
  Maximize2,
  MapPin,
  Route,
} from 'lucide-react';
import type { MasteryStatus, StreetRecord } from '../types/streets';
import { formatDistance, getSectorLabel } from '../utils/streetLogic';

interface StreetPlaqueCardProps {
  street: StreetRecord | null;
  loading: boolean;
  loadingGeometry: boolean;
  streetLengthMeters?: number | null;
  status: MasteryStatus | undefined;
  source: 'ban' | 'offline' | 'none' | null;
  errorMessage: string | null;
  onSetStatus: (street: StreetRecord, status: MasteryStatus) => void;
  onCenterStreet: (street: StreetRecord) => void;
  onShowWholeCity: () => void;
  onClear: () => void;
}

export const StreetPlaqueCard: React.FC<StreetPlaqueCardProps> = ({
  street,
  loading,
  loadingGeometry,
  streetLengthMeters,
  status,
  source,
  errorMessage,
  onSetStatus,
  onCenterStreet,
  onShowWholeCity,
  onClear,
}) => {
  if (loading) {
    return (
      <div className="animate-sheet-rise rounded-2xl border border-slate-200/80 bg-white/95 p-4 shadow-sm">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-700">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-red-50 text-[#b31814]">
            <Loader2 className="h-4 w-4 animate-spin" />
          </div>
          <span>Identification de la rue…</span>
        </div>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className="animate-sheet-rise rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50 to-orange-50/60 p-4 text-sm text-amber-950 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <p className="leading-relaxed">{errorMessage}</p>
          <button
            type="button"
            onClick={onClear}
            aria-label="Fermer le message"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-amber-800 transition-colors hover:bg-amber-200/60"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  if (!street) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-gradient-to-br from-slate-50/95 via-white to-amber-50/40 p-4 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#dc2626] to-[#991b1b] text-white shadow-md shadow-red-900/20">
            <Compass className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-slate-900">
              Explorez le réseau du Havre
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Les villes et quartiers restent visibles. Touchez une rue pour révéler son
              nom officiel et son tracé complet.
            </p>
          </div>
        </div>

        {/* Clean visual road hierarchy legend */}
        <div className="mt-3.5 grid grid-cols-3 gap-2 border-t border-slate-200/70 pt-3 text-[11px] font-medium text-slate-600">
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-4 rounded-full border border-slate-500/80 bg-white shadow-xs" />
            <span>Rues</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-4 rounded-full border border-[#c99313] bg-[#fcd34d] shadow-xs" />
            <span>Avenues</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-4 rounded-full border border-[#c2410c] bg-[#fb923c] shadow-xs" />
            <span>Axes</span>
          </div>
        </div>
      </div>
    );
  }

  const cityName = street.city?.trim() || 'Le Havre';

  return (
    <div
      className="animate-sheet-rise overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_12px_32px_-12px_rgba(12,29,58,0.22)]"
      data-testid="street-plaque-card"
    >
      {/* Authentic French enameled plaque de rue header */}
      <div className="bg-gradient-to-br from-[#0c1d3a] via-[#10264c] to-[#17325e] p-2.5 text-white">
        <div className="rounded-xl border border-white/20 px-3 py-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold leading-snug tracking-tight text-white">
                {street.name}
              </h2>
              <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-200">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#f87171]" />
                <span className="font-semibold text-white">{cityName}</span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="font-mono-nums text-sky-200">{street.postcode}</span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="text-slate-200">
                  {street.quartier || getSectorLabel(street.postcode)}
                </span>
              </p>
              {((typeof streetLengthMeters === 'number' && streetLengthMeters > 0) ||
                (typeof street.distance === 'number' && street.distance > 0)) && (
                <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-300/90">
                  {typeof streetLengthMeters === 'number' && streetLengthMeters > 0 && (
                    <span className="inline-flex items-center gap-1 font-mono-nums">
                      <Route className="h-3 w-3 text-[#f87171]" />
                      Tracé {formatDistance(streetLengthMeters)}
                    </span>
                  )}
                  {typeof street.distance === 'number' && street.distance > 0 && (
                    <span className="font-mono-nums">
                      à {formatDistance(street.distance)} du clic
                    </span>
                  )}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClear}
              aria-label={`Fermer la fiche de ${street.name}`}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/15 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Mastery controls */}
      <div className="p-3.5">
        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
          <span className="font-medium">Niveau de maîtrise</span>
          {loadingGeometry ? (
            <span className="flex items-center gap-1 text-[#b31814]">
              <Loader2 className="h-3 w-3 animate-spin" />
              Tracé complet…
            </span>
          ) : source === 'offline' ? (
            <span>Mode hors ligne</span>
          ) : null}
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => onSetStatus(street, 'to_review')}
            className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-semibold whitespace-nowrap transition-all active:scale-[0.98] ${
              status === 'to_review'
                ? 'border-amber-500 bg-gradient-to-br from-amber-50 to-orange-50 text-amber-900 shadow-xs'
                : 'border-slate-200 bg-white text-slate-700 hover:border-amber-300 hover:bg-amber-50/40'
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            À revoir
          </button>
          <button
            type="button"
            onClick={() => onSetStatus(street, 'learning')}
            className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-semibold whitespace-nowrap transition-all active:scale-[0.98] ${
              status === 'learning'
                ? 'border-[#0c1d3a] bg-[#0c1d3a] text-white shadow-sm'
                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Clock className="h-3.5 w-3.5 shrink-0" />
            En cours
          </button>
          <button
            type="button"
            onClick={() => onSetStatus(street, 'mastered')}
            className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-semibold whitespace-nowrap transition-all active:scale-[0.98] ${
              status === 'mastered'
                ? 'border-emerald-600 bg-gradient-to-br from-emerald-50 to-teal-50 text-emerald-900 shadow-xs'
                : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/40'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            Maîtrisée
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onCenterStreet(street)}
            className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800 whitespace-nowrap transition-all hover:bg-slate-100 active:scale-[0.98]"
          >
            <Maximize2 className="h-3.5 w-3.5 shrink-0 text-[#b31814]" />
            Toute la rue
          </button>
          <button
            type="button"
            onClick={onShowWholeCity}
            className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800 whitespace-nowrap transition-all hover:bg-slate-100 active:scale-[0.98]"
          >
            <Compass className="h-3.5 w-3.5 shrink-0 text-[#0c1d3a]" />
            Toute la ville
          </button>
        </div>
      </div>
    </div>
  );
};
