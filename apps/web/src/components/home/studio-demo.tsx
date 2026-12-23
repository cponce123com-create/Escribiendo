"use client";

import { useEffect, useRef, useState } from "react";
import { DEMO_SCENES } from "./demo-scenes";
import styles from "./home.module.css";

const PHONE = "(max-width: 740px)";

/**
 * Recorrido grabado con la aplicación real.
 *
 * Solo se descarga al llegar a la vista, y no arranca solo si la persona pidió
 * menos movimiento o está ahorrando datos. Sin vídeo queda la imagen fija.
 */
export function StudioDemo() {
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const paused = useRef(false);
  const [phone, setPhone] = useState(false);
  const [scene, setScene] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const starts = DEMO_SCENES.map((item) => (phone ? item.phone : item.wide));

  /** Carga el vídeo que corresponde a la pantalla y lo reproduce. */
  const play = (at?: number) => {
    const element = video.current;
    if (!element) return;
    const small = window.matchMedia(PHONE).matches;
    const source = small ? "/videos/recorrido-movil.mp4" : "/videos/recorrido.mp4";
    if (element.getAttribute("src") !== source) {
      element.src = source;
      setPhone(small);
    }
    if (at !== undefined) element.currentTime = at;
    // Si el navegador no deja arrancar, sigue la imagen fija y el botón.
    element.play().catch(() => setPlaying(false));
  };

  useEffect(() => {
    const target = frame.current;
    if (!target) return;
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
      ?.saveData;
    const quiet = window.matchMedia("(prefers-reduced-motion: reduce)").matches || saving;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (!entry.isIntersecting) video.current?.pause();
        else if (!quiet && !paused.current) play();
      },
      { threshold: 0.35 },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  // La fila de escenas acompaña al vídeo sin mover la página.
  useEffect(() => {
    const row = list.current,
      item = row?.children[scene] as HTMLElement | undefined;
    if (row && item)
      row.scrollTo({
        left: item.offsetLeft - (row.clientWidth - item.offsetWidth) / 2,
        behavior: "smooth",
      });
  }, [scene]);

  const current = DEMO_SCENES[scene]!;
  return (
    <figure id="recorrido" className={styles.demo} aria-label="Recorrido por Escribiendo">
      <div className={styles.screen} ref={frame}>
        <picture>
          <source media={PHONE} srcSet="/videos/recorrido-movil.webp" width={840} height={1360} />
          {/* Imagen local ya optimizada: la CSP bloquea los estilos de next/image. */}
          {}
          <img
            src="/videos/recorrido.webp"
            alt="Editor de Escribiendo con un capítulo de la novela Donde vuelve el agua"
            width={1280}
            height={800}
            fetchPriority="high"
          />
        </picture>
        <video
          ref={video}
          muted
          loop
          playsInline
          preload="none"
          data-ready={started && !failed}
          aria-label="Vídeo sin sonido: un puntero recorre las herramientas de Escribiendo"
          onPlaying={() => {
            setPlaying(true);
            setStarted(true);
          }}
          onPause={() => setPlaying(false)}
          onError={() => {
            setFailed(true);
            setPlaying(false);
          }}
          onTimeUpdate={(event) => {
            const now = event.currentTarget.currentTime + 0.05;
            const next = starts.filter((start) => now >= start).length - 1;
            if (next >= 0) setScene(next);
          }}
        />
        {failed ? null : (
          <button
            type="button"
            className={styles.playback}
            onClick={() => {
              paused.current = playing;
              if (playing) video.current?.pause();
              else play();
            }}
          >
            <span aria-hidden="true">{playing ? "❚❚" : "▶"}</span>
            {playing ? "Pausar" : "Ver recorrido"}
          </button>
        )}
      </div>
      <figcaption>
        <strong>{current.name}.</strong> {current.caption}
      </figcaption>
      <div className={styles.scenes} role="group" aria-label="Escenas del recorrido" ref={list}>
        {DEMO_SCENES.map((item, index) => (
          <button
            type="button"
            key={item.id}
            aria-pressed={index === scene}
            onClick={() => {
              paused.current = false;
              setScene(index);
              play(window.matchMedia(PHONE).matches ? item.phone : item.wide);
            }}
          >
            {item.name}
          </button>
        ))}
      </div>
    </figure>
  );
}
