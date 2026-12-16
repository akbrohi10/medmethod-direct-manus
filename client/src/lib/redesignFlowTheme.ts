import { useLayoutEffect } from "react";

type RedesignThemeApi = {
  refresh: () => boolean;
  isActive: () => boolean;
  mapInlineColors: () => number;
};

declare global {
  interface Window { MmdRedesignTheme?: RedesignThemeApi; }
}

export function refreshRedesignFlowTheme(): void {
  if (typeof window !== "undefined") window.MmdRedesignTheme?.refresh();
}

export function isRedesignFlowTheme(): boolean {
  return typeof document !== "undefined" && document.documentElement.getAttribute("data-mmd-redesign-theme") === "green";
}

/** Color-only pre-paint pass; live pages and non-color properties are untouched. */
export function useRedesignFlowColors(): void {
  useLayoutEffect(() => {
    if (isRedesignFlowTheme()) window.MmdRedesignTheme?.mapInlineColors();
  });
}
