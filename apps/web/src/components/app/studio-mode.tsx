"use client";

import { createContext, useContext, type ReactNode } from "react";

interface StudioModeValue {
  advanced: boolean;
  team: boolean;
}

const StudioModeContext = createContext<StudioModeValue>({ advanced: false, team: false });

export function StudioModeProvider({
  advanced,
  team,
  children,
}: StudioModeValue & { children: ReactNode }) {
  return (
    <StudioModeContext.Provider value={{ advanced, team }}>{children}</StudioModeContext.Provider>
  );
}

/** Qué herramientas enseñar en este navegador. Sin proveedor, solo las esenciales. */
export function useStudioMode(): StudioModeValue {
  return useContext(StudioModeContext);
}
