"use client";

import { createContext, type ReactNode, useContext } from "react";

const SettingsLoadingUsageContext = createContext(false);

export function SettingsLoadingUsageProvider({
  showUsage,
  children,
}: Readonly<{ showUsage: boolean; children: ReactNode }>) {
  return (
    <SettingsLoadingUsageContext.Provider value={showUsage}>
      {children}
    </SettingsLoadingUsageContext.Provider>
  );
}

export function useSettingsLoadingUsageVisible(override?: boolean): boolean {
  const fromContext = useContext(SettingsLoadingUsageContext);
  return override ?? fromContext;
}
