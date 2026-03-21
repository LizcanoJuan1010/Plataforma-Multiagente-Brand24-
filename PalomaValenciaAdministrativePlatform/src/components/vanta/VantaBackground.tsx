"use client";

import { useEffect, useRef, useState } from "react";

interface VantaBackgroundProps {
  className?: string;
  vantaOptions?: Record<string, unknown>;
}

export function VantaBackground({ className, vantaOptions }: VantaBackgroundProps) {
  const vantaRef = useRef<HTMLDivElement>(null);
  const effectRef = useRef<any>(null);
  const [shouldLoad, setShouldLoad] = useState(false);

  useEffect(() => {
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isMobile = window.innerWidth < 768;
    if (prefersReduced || isMobile) return;
    setShouldLoad(true);
  }, []);

  useEffect(() => {
    if (!shouldLoad || effectRef.current) return;

    let mounted = true;

    const loadVanta = async () => {
      try {
        const THREE = await import("three");
        const VANTA = await import("vanta/dist/vanta.net.min");

        if (!mounted || !vantaRef.current) return;

        effectRef.current = VANTA.default({
          el: vantaRef.current,
          THREE,
          mouseControls: true,
          touchControls: false,
          gyroControls: false,
          minHeight: 200.0,
          minWidth: 200.0,
          scale: 1.0,
          scaleMobile: 0.5,
          color: 0xf2c94c,
          backgroundColor: 0x122b57,
          points: 7.0,
          maxDistance: 20.0,
          spacing: 20.0,
          showDots: true,
          ...vantaOptions,
        });
      } catch (err) {
        console.warn("Vanta.js could not load:", err);
      }
    };

    // Defer loading to not block initial paint
    const id = setTimeout(loadVanta, 150);

    return () => {
      mounted = false;
      clearTimeout(id);
    };
  }, [shouldLoad]);

  useEffect(() => {
    return () => {
      if (effectRef.current?.destroy) {
        effectRef.current.destroy();
        effectRef.current = null;
      }
    };
  }, []);

  return <div ref={vantaRef} className={className} />;
}
