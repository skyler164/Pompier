import React, { useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { StreetRecord } from '../types/streets';
import { searchStreets } from '../utils/streetLogic';

interface StreetSearchBoxProps {
  catalog: StreetRecord[];
  onSelect: (street: StreetRecord) => void;
  placeholder?: string;
}

export const StreetSearchBox: React.FC<StreetSearchBoxProps> = ({
  catalog,
  onSelect,
  placeholder = 'Rechercher une rue du Havre…',
}) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const suggestions = useMemo(() => {
    if (!query.trim()) return [];
    return searchStreets(catalog, query, 'all', 8);
  }, [catalog, query]);

  const handleChoose = (street: StreetRecord) => {
    onSelect(street);
    setQuery('');
    setOpen(false);
    inputRef.current?.blur();
  };

  return (
    <div className="relative w-full">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            // Delay close so click on suggestion registers cleanly
            setTimeout(() => setOpen(false), 160);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && suggestions.length > 0) {
              e.preventDefault();
              handleChoose(suggestions[0]);
            }
            if (e.key === 'Escape') {
              setOpen(false);
              setQuery('');
            }
          }}
          placeholder={placeholder}
          aria-label="Rechercher une rue du Havre"
          className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#b31814] focus:outline-none focus:ring-2 focus:ring-red-100"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="Effacer la recherche"
            className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && query.trim().length > 0 && (
        <div
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl"
          role="listbox"
          aria-label="Suggestions de rues"
        >
          {suggestions.length === 0 ? (
            <p className="px-3.5 py-3 text-xs text-slate-500">
              Aucune rue trouvée pour « {query} ».
            </p>
          ) : (
            suggestions.map((street) => (
              <button
                key={street.id}
                type="button"
                role="option"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleChoose(street);
                }}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-sm transition-colors hover:bg-slate-50"
              >
                <span className="truncate font-medium text-slate-900">
                  {street.name}
                </span>
                <span className="shrink-0 font-mono-nums text-xs text-slate-500">
                  {street.postcode}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};
