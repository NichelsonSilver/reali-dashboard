import { useSyncExternalStore } from "react";

// El mismo corte que usa movil.css: si cambia uno, cambia el otro.
const CONSULTA = "(max-width: 767px)";

export const esMovil = () => window.matchMedia(CONSULTA).matches;

function suscribir(avisar: () => void) {
  const mq = window.matchMedia(CONSULTA);
  mq.addEventListener("change", avisar);
  return () => mq.removeEventListener("change", avisar);
}

/** Celular en vertical: menú abajo, filtros a pantalla completa y mapas que no atrapan el scroll. */
export const useEsMovil = () => useSyncExternalStore(suscribir, esMovil);
