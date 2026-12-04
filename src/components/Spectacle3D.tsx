import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Layers, Move3d } from 'lucide-react';
import {
  CubeFaceContent,
  MaterialFinish,
  TranslationBundle,
} from '../i18n/translations';

function normalizeAngle(deg: number): number {
  const mod = ((deg % 360) + 360) % 360;
  return Math.round(mod);
}

interface Spectacle3DProps {
  copy: TranslationBundle['spectacle'];
  externalFinish?: { finish: MaterialFinish; nonce: number } | null;
}

export const Spectacle3D: React.FC<Spectacle3DProps> = ({
  copy,
  externalFinish,
}) => {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [isAutoSpinning, setIsAutoSpinning] = useState(true);
  const [isExploded, setIsExploded] = useState(false);
  const [material, setMaterial] = useState<MaterialFinish>('teal-glass');
  const [activeFaceId, setActiveFaceId] = useState<CubeFaceContent['id']>('front');
  const [rotation, setRotation] = useState({ x: -18, y: 28 });

  const rotationRef = useRef({ x: -18, y: 28 });
  const targetRef = useRef<{ x: number; y: number } | null>(null);
  const velocityRef = useRef({ vx: 0, vy: 0 });
  const isDraggingRef = useRef(false);
  const lastPointerRef = useRef({ x: 0, y: 0 });
  const autoSpinRef = useRef(true);

  const activeFace =
    copy.faces.find((face) => face.id === activeFaceId) ?? copy.faces[0];

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleMediaChange = () => {
      setPrefersReducedMotion(mediaQuery.matches);
      if (mediaQuery.matches) {
        setIsAutoSpinning(false);
        autoSpinRef.current = false;
      }
    };
    handleMediaChange();
    mediaQuery.addEventListener('change', handleMediaChange);
    return () => mediaQuery.removeEventListener('change', handleMediaChange);
  }, []);

  useEffect(() => {
    autoSpinRef.current = isAutoSpinning;
  }, [isAutoSpinning]);

  useEffect(() => {
    if (externalFinish) {
      setMaterial(externalFinish.finish);
    }
  }, [externalFinish]);

  useEffect(() => {
    let frameId: number;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 16.67, 2.5);
      lastTime = now;

      if (!isDraggingRef.current) {
        if (targetRef.current) {
          const dx = targetRef.current.x - rotationRef.current.x;
          const dy = targetRef.current.y - rotationRef.current.y;
          rotationRef.current.x += dx * 0.12 * dt;
          rotationRef.current.y += dy * 0.12 * dt;
          if (Math.abs(dx) < 0.15 && Math.abs(dy) < 0.15) {
            rotationRef.current.x = targetRef.current.x;
            rotationRef.current.y = targetRef.current.y;
            targetRef.current = null;
          }
        } else {
          if (
            Math.abs(velocityRef.current.vx) > 0.01 ||
            Math.abs(velocityRef.current.vy) > 0.01
          ) {
            rotationRef.current.x += velocityRef.current.vx * dt;
            rotationRef.current.y += velocityRef.current.vy * dt;
            velocityRef.current.vx *= 0.93;
            velocityRef.current.vy *= 0.93;
          } else if (autoSpinRef.current) {
            rotationRef.current.y += 0.35 * dt;
            rotationRef.current.x += Math.sin(now * 0.0006) * 0.08 * dt;
          }
        }
        setRotation({
          x: rotationRef.current.x,
          y: rotationRef.current.y,
        });
      }

      frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = true;
    targetRef.current = null;
    velocityRef.current = { vx: 0, vy: 0 };
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    const dx = e.clientX - lastPointerRef.current.x;
    const dy = e.clientY - lastPointerRef.current.y;
    lastPointerRef.current = { x: e.clientX, y: e.clientY };

    const sensitivity = 0.45;
    rotationRef.current.y += dx * sensitivity;
    rotationRef.current.x -= dy * sensitivity;
    velocityRef.current = {
      vx: -dy * sensitivity * 0.65,
      vy: dx * sensitivity * 0.65,
    };

    setRotation({
      x: rotationRef.current.x,
      y: rotationRef.current.y,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if already released
    }
  };

  const focusFace = (face: CubeFaceContent) => {
    setActiveFaceId(face.id);
    setIsAutoSpinning(false);
    autoSpinRef.current = false;
    velocityRef.current = { vx: 0, vy: 0 };
    targetRef.current = { x: face.targetX, y: face.targetY };
  };

  const handleReset = () => {
    setActiveFaceId('front');
    setIsExploded(false);
    velocityRef.current = { vx: 0, vy: 0 };
    targetRef.current = { x: -18, y: 28 };
    if (!prefersReducedMotion) {
      setIsAutoSpinning(true);
      autoSpinRef.current = true;
    }
  };

  const translateDistance = isExploded ? 130 : 96;

  const getFaceClass = (): string => {
    switch (material) {
      case 'burgundy-metal':
        return 'bg-[#8A003C]/85 border-2 border-[#00B8D4]/80 shadow-[inset_0_0_28px_rgba(0,184,212,0.22)]';
      case 'lavender-grid':
        return 'bg-[#1A1A1D]/72 border-2 border-[#B39DDB]/85 shadow-[inset_0_0_24px_rgba(179,157,219,0.22)]';
      case 'teal-glass':
      default:
        return 'bg-[#00B8D4]/72 border-2 border-[#8A003C] shadow-[inset_0_0_26px_rgba(26,26,29,0.45)]';
    }
  };

  const faceStyleBase = getFaceClass();

  const faceTransforms: Record<CubeFaceContent['id'], string> = {
    front: `rotateY(0deg) translateZ(${translateDistance}px)`,
    back: `rotateY(180deg) translateZ(${translateDistance}px)`,
    right: `rotateY(90deg) translateZ(${translateDistance}px)`,
    left: `rotateY(-90deg) translateZ(${translateDistance}px)`,
    top: `rotateX(90deg) translateZ(${translateDistance}px)`,
    bottom: `rotateX(-90deg) translateZ(${translateDistance}px)`,
  };

  return (
    <div className="bg-[#232327] border border-white/10 rounded-xl p-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div className="flex items-center gap-2 text-sm text-[#B39DDB]">
          <Move3d className="w-4 h-4 text-[#00B8D4] shrink-0" aria-hidden="true" />
          <span>{copy.dragHint}</span>
        </div>
        <div
          className="font-mono-tabular text-xs text-[#E0E0E0]/80"
          dir="ltr"
          aria-label={copy.anglesAria}
        >
          X: {String(normalizeAngle(rotation.x)).padStart(3, '0')}° · Y:{' '}
          {String(normalizeAngle(rotation.y)).padStart(3, '0')}°
        </div>
      </div>

      <div
        role="region"
        aria-label={activeFace.title}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative h-[280px] sm:h-[310px] w-full flex items-center justify-center spectacle-perspective cursor-grab active:cursor-grabbing select-none touch-none overflow-hidden rounded-lg bg-[#1A1A1D]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              material === 'burgundy-metal'
                ? 'radial-gradient(circle at center, rgba(138, 0, 60, 0.26) 0%, rgba(26, 26, 29, 0) 68%)'
                : material === 'lavender-grid'
                ? 'radial-gradient(circle at center, rgba(179, 157, 219, 0.18) 0%, rgba(26, 26, 29, 0) 68%)'
                : 'radial-gradient(circle at center, rgba(0, 184, 212, 0.18) 0%, rgba(26, 26, 29, 0) 68%)',
          }}
        />

        <div
          className="relative w-[192px] h-[192px] spectacle-preserve-3d"
          style={{
            transform: `rotateX(${rotation.x}deg) rotateY(${rotation.y}deg)`,
          }}
        >
          <div
            aria-hidden="true"
            className="absolute inset-0 m-auto w-20 h-20 spectacle-preserve-3d pointer-events-none"
            style={{ transform: 'rotateX(45deg) rotateY(45deg)' }}
          >
            <div
              className="w-full h-full border border-[#B39DDB]/80 bg-[#8A003C]/55 shadow-[0_0_28px_rgba(0,184,212,0.4)]"
              style={{ transform: 'translateZ(40px)' }}
            />
            <div
              className="absolute inset-0 border border-[#00B8D4]/80 bg-[#00B8D4]/30"
              style={{ transform: 'rotateY(90deg) translateZ(40px)' }}
            />
          </div>

          {copy.faces.map((face) => {
            const isSelected = activeFace.id === face.id;
            return (
              <button
                key={face.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  focusFace(face);
                }}
                aria-label={`${face.label}: ${face.title}`}
                className={`spectacle-face absolute inset-0 w-full h-full flex flex-col items-center justify-center p-4 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00B8D4] ${faceStyleBase} ${
                  isSelected ? 'ring-1 ring-[#B39DDB]/70' : ''
                }`}
                style={{ transform: faceTransforms[face.id] }}
              >
                {material === 'lavender-grid' && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-2 border border-dashed border-[#B39DDB]/45"
                  />
                )}
                <span className="font-display text-sm font-semibold text-white tracking-wide">
                  {face.label}
                </span>
                <span className="mt-1 font-mono-tabular text-[11px] text-white/85">
                  {face.metric}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-white/10 pt-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#B39DDB]">
            <span>
              {copy.selectedFacePrefix}: {activeFace.label}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular text-[#00B8D4]">{activeFace.metric}</span>
          </div>
          <h3 className="font-display text-lg font-semibold text-[#E0E0E0] mt-1">
            {activeFace.title}
          </h3>
          <p className="text-sm text-[#E0E0E0]/80 mt-0.5 leading-relaxed">
            {activeFace.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsAutoSpinning((prev) => !prev)}
            className="inline-flex items-center gap-2 px-3 py-2 min-h-[40px] text-xs font-medium rounded-lg border border-white/15 bg-[#1A1A1D] text-[#E0E0E0] hover:border-[#00B8D4] hover:text-[#00B8D4] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#00B8D4]"
          >
            {isAutoSpinning ? (
              <>
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{copy.pauseSpin}</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{copy.resumeSpin}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsExploded((prev) => !prev)}
            aria-pressed={isExploded}
            className={`inline-flex items-center gap-2 px-3 py-2 min-h-[40px] text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#00B8D4] ${
              isExploded
                ? 'bg-[#00B8D4] text-[#1A1A1D] border-[#00B8D4]'
                : 'bg-[#1A1A1D] text-[#E0E0E0] border-white/15 hover:border-[#00B8D4] hover:text-[#00B8D4]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isExploded ? copy.assembleView : copy.explodeView}</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            aria-label={copy.resetViewAria}
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-white/15 bg-[#1A1A1D] text-[#E0E0E0] hover:border-[#B39DDB] hover:text-[#B39DDB] transition-colors shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#00B8D4]"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-white/10">
        <div>
          <span className="block text-xs text-[#B39DDB] mb-2">{copy.materialLabel}</span>
          <div className="flex flex-wrap gap-1.5 bg-[#1A1A1D] p-1.5 rounded-lg border border-white/10">
            {(['teal-glass', 'burgundy-metal', 'lavender-grid'] as MaterialFinish[]).map(
              (finish) => {
                const active = material === finish;
                return (
                  <button
                    key={finish}
                    type="button"
                    onClick={() => setMaterial(finish)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#00B8D4] ${
                      active
                        ? 'bg-[#8A003C] text-white'
                        : 'text-[#E0E0E0]/80 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {copy.materials[finish].label}
                  </button>
                );
              }
            )}
          </div>
        </div>

        <div>
          <span className="block text-xs text-[#B39DDB] mb-2">{copy.focusFaceLabel}</span>
          <div className="flex flex-wrap gap-1.5 bg-[#1A1A1D] p-1.5 rounded-lg border border-white/10">
            {copy.faces.map((face) => {
              const active = activeFace.id === face.id;
              return (
                <button
                  key={face.id}
                  type="button"
                  onClick={() => focusFace(face)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#00B8D4] ${
                    active
                      ? 'bg-[#00B8D4] text-[#1A1A1D]'
                      : 'text-[#E0E0E0]/80 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {face.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
