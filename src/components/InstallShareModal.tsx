import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Share2, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface InstallShareModalProps {
  open: boolean;
  onClose: () => void;
}

export const InstallShareModal: React.FC<InstallShareModalProps> = ({
  open,
  onClose,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [copied, setCopied] = useState(false);
  const [copyHint, setCopyHint] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname === '/' ? '' : window.location.pathname}`
      : '';

  const fallbackCopy = (): boolean => {
    const el = inputRef.current;
    if (!el) return false;
    try {
      el.focus();
      el.select();
      el.setSelectionRange(0, shareUrl.length);
      return document.execCommand('copy');
    } catch {
      return false;
    }
  };

  const handleShare = async () => {
    setCopyHint(null);
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Rues du Havre',
          text: 'Application gratuite pour apprendre les rues du Havre sur carte interactive.',
          url: shareUrl,
        });
        return;
      } catch (err) {
        // User canceled native share dialog -> do not show error
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setCopyHint('Lien copié ! Envoyez-le par SMS, e-mail ou WhatsApp.');
      setTimeout(() => {
        setCopied(false);
        setCopyHint(null);
      }, 3500);
    } catch {
      if (fallbackCopy()) {
        setCopied(true);
        setCopyHint('Lien copié ! Envoyez-le par SMS, e-mail ou WhatsApp.');
        setTimeout(() => {
          setCopied(false);
          setCopyHint(null);
        }, 3500);
      } else {
        inputRef.current?.select();
        setCopyHint('Maintenez appuyé ou faites Ctrl+C pour copier le lien.');
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-share-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-sheet-rise w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="install-share-title"
              className="font-display text-lg font-bold text-slate-900"
            >
              Installer & partager
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Utilisez Rues du Havre comme une vraie application sur téléphone ou
              ordinateur, même hors ligne.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre d'installation"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Install section */}
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/80 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Smartphone className="h-4 w-4 text-[#b31814]" />
            <span>Installation rapide</span>
          </div>

          {isInstalled ? (
            <p className="mt-2 text-sm text-emerald-800">
              L’application est déjà installée sur cet appareil.
            </p>
          ) : isInstallable ? (
            <div className="mt-3">
              <button
                type="button"
                onClick={async () => {
                  const ok = await install();
                  if (ok) onClose();
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#b31814] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#8f120f]"
              >
                <Download className="h-4 w-4" />
                Installer sur cet appareil
              </button>
            </div>
          ) : isIOS ? (
            <ol className="mt-2.5 list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
              <li>
                Touchez le bouton <strong>Partager</strong> en bas de Safari.
              </li>
              <li>
                Faites défiler et choisissez <strong>Sur l’écran d’accueil</strong>.
              </li>
              <li>
                Validez avec <strong>Ajouter</strong>.
              </li>
            </ol>
          ) : (
            <div className="mt-2.5 space-y-1.5 text-sm text-slate-700">
              <p>
                <strong>Sur Android (Chrome)</strong> : menu ⋮ →{' '}
                <em>Ajouter à l’écran d’accueil</em> ou <em>Installer l’application</em>.
              </p>
              <p>
                <strong>Sur iPhone / iPad (Safari)</strong> : bouton <em>Partager</em> →{' '}
                <em>Sur l’écran d’accueil</em>.
              </p>
            </div>
          )}
        </div>

        {/* Share with friends section */}
        <div className="mt-4">
          <p className="text-xs font-medium text-slate-600">
            Partager le lien d’installation
          </p>
          <div className="mt-2 flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              readOnly
              value={shareUrl}
              onClick={(e) => (e.target as HTMLInputElement).select()}
              aria-label="Lien de partage de l'application"
              className="min-h-[42px] flex-1 truncate rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono-nums text-xs text-slate-700"
            />
            <button
              type="button"
              onClick={handleShare}
              className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Copié
                </>
              ) : typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                <>
                  <Share2 className="h-3.5 w-3.5" />
                  Partager
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copier
                </>
              )}
            </button>
          </div>
          {copyHint && (
            <p
              className={`mt-1.5 text-xs font-medium ${copied ? 'text-emerald-700' : 'text-slate-600'}`}
              role="status"
            >
              {copyHint}
            </p>
          )}
        </div>

        {/* Pedagogical & attribution footer */}
        <div className="mt-5 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-500">
          <p>
            Outil pédagogique d’entraînement uniquement — non destiné à l’engagement
            opérationnel ni à la navigation d’urgence.
          </p>
          <p className="mt-1">
            Fond de carte : OpenStreetMap & OpenFreeMap (100 % gratuit) · Imagerie : Esri ·
            Répertoire officiel : Base Adresse Nationale (data.gouv.fr).
          </p>
        </div>
      </div>
    </div>
  );
};
