import React, { useEffect, useState } from 'react';
import { Sliders, X, Monitor, Zap } from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  fpsLimit: number;
  onFpsLimitChange: (val: number) => void;
  vsync: boolean;
  onVsyncChange: (val: boolean) => void;
  brightness: number;
  onBrightnessChange: (val: number) => void;
  showShadows: boolean;
  onShowShadowsChange: (val: boolean) => void;
  autoFireKey: string;
  onAutoFireKeyChange: (val: string) => void;
  abilityKey: string;
  onAbilityKeyChange: (val: string) => void;
  nexusKey: string;
  onNexusKeyChange: (val: string) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  fpsLimit,
  onFpsLimitChange,
  vsync,
  onVsyncChange,
  brightness,
  onBrightnessChange,
  showShadows,
  onShowShadowsChange,
  autoFireKey,
  onAutoFireKeyChange,
  abilityKey,
  onAbilityKeyChange,
  nexusKey,
  onNexusKeyChange,
}) => {
  const [listeningKey, setListeningKey] = useState<'auto' | 'ability' | 'nexus' | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setListeningKey(null);
      return;
    }

    const onKey = (e: KeyboardEvent) => {
      if (listeningKey) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') {
          setListeningKey(null);
          return;
        }
        let key = e.key.toUpperCase();
        if (e.code === 'Space' || key === ' ') {
          key = 'Space';
        }
        if (key.length === 1 || key === 'Space') {
          if (listeningKey === 'auto') onAutoFireKeyChange(key);
          if (listeningKey === 'ability') onAbilityKeyChange(key);
          if (listeningKey === 'nexus') onNexusKeyChange(key);
        }
        setListeningKey(null);
        return;
      }

      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, listeningKey, onAutoFireKeyChange, onAbilityKeyChange, onNexusKeyChange, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !listeningKey) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-lg bg-[#141722] border border-[#343b52] p-6 shadow-2xl space-y-6">
        <div className="flex items-center justify-between border-b border-[#252b3d] pb-3">
          <div className="flex items-center gap-2 text-white">
            <Sliders className="w-5 h-5 text-amber-400" />
            <h2 className="text-lg font-bold">Game Settings &amp; Optimisation</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4 text-xs">
          {/* Performance & Display */}
          <div className="space-y-3 bg-[#0d1018] border border-[#262c3f] p-4">
            <div className="font-semibold text-sky-300 flex items-center gap-1.5">
              <Monitor className="w-4 h-4" />
              Performance &amp; Graphics
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-300">FPS Limit Target</span>
              <div className="flex items-center gap-2">
                {[60, 120, 144, 240].map((fps) => (
                  <button
                    key={fps}
                    type="button"
                    onClick={() => onFpsLimitChange(fps)}
                    className={`px-2.5 py-1 font-mono border transition-colors cursor-pointer ${
                      fpsLimit === fps
                        ? 'bg-amber-500 border-amber-400 text-slate-950 font-bold'
                        : 'bg-[#181c2b] border-[#343b52] text-slate-300 hover:text-white'
                    }`}
                  >
                    {fps}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-300">V-Sync / Smooth Frame Pacing</span>
              <button
                type="button"
                onClick={() => onVsyncChange(!vsync)}
                className={`px-3 py-1 font-mono border transition-colors cursor-pointer ${
                  vsync
                    ? 'bg-emerald-600 border-emerald-500 text-white font-bold'
                    : 'bg-[#181c2b] border-[#343b52] text-slate-400'
                }`}
              >
                {vsync ? 'ENABLED' : 'DISABLED'}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-300">Character &amp; Entity Shadows</span>
              <button
                type="button"
                onClick={() => onShowShadowsChange(!showShadows)}
                className={`px-3 py-1 font-mono border transition-colors cursor-pointer ${
                  showShadows
                    ? 'bg-emerald-600 border-emerald-500 text-white font-bold'
                    : 'bg-[#181c2b] border-[#343b52] text-slate-400'
                }`}
              >
                {showShadows ? 'SHADOWS ON' : 'SHADOWS OFF'}
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-slate-300">
                <span>World Brightness</span>
                <span className="font-mono text-amber-300">{brightness}%</span>
              </div>
              <input
                type="range"
                min="60"
                max="150"
                value={brightness}
                onChange={(e) => onBrightnessChange(parseInt(e.target.value, 10))}
                className="w-full accent-amber-500 cursor-pointer"
              />
            </div>
          </div>

          {/* Keybinds */}
          <div className="space-y-3 bg-[#0d1018] border border-[#262c3f] p-4">
            <div className="font-semibold text-amber-300 flex items-center gap-1.5">
              <Zap className="w-4 h-4" />
              Custom Keybindings
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-300">Auto-Fire Toggle (Default: T)</span>
              <button
                type="button"
                onClick={() => setListeningKey('auto')}
                className="px-3 py-1 font-mono bg-[#181c2b] border border-[#343b52] text-amber-300 hover:border-amber-400 cursor-pointer"
              >
                {listeningKey === 'auto' ? 'Press any key...' : `[ ${autoFireKey} ]`}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-300">Class Ability (Default: Space)</span>
              <button
                type="button"
                onClick={() => setListeningKey('ability')}
                className="px-3 py-1 font-mono bg-[#181c2b] border border-[#343b52] text-amber-300 hover:border-amber-400 cursor-pointer"
              >
                {listeningKey === 'ability' ? 'Press any key...' : `[ ${abilityKey} ]`}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-300">Teleport to Nexus (Default: R)</span>
              <button
                type="button"
                onClick={() => setListeningKey('nexus')}
                className="px-3 py-1 font-mono bg-[#181c2b] border border-[#343b52] text-amber-300 hover:border-amber-400 cursor-pointer"
              >
                {listeningKey === 'nexus' ? 'Press any key...' : `[ ${nexusKey} ]`}
              </button>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-[#252b3d]">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors cursor-pointer"
          >
            Apply &amp; Save
          </button>
        </div>
      </div>
    </div>
  );
};
