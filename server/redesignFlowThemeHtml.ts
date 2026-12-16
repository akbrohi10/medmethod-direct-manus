export const REDESIGN_FLOW_THEME_SCRIPT = '<script data-mmd-redesign-flow-theme src="/assets/redesign-flow-theme.js?v=20261216"></script>';
export const REDESIGN_FLOW_THEME_STYLE = '<link data-mmd-redesign-flow-theme rel="stylesheet" href="/assets/redesign-flow-theme.css?v=20261216">';

/** Client-side origin flag selects colors; no API, tracking or form logic changes. */
export function injectRedesignFlowTheme(html: string): string {
  if (html.includes('src="/assets/redesign-flow-theme.js')) return html;
  return html.replace(/<head\b[^>]*>/i, head => `${head}\n${REDESIGN_FLOW_THEME_SCRIPT}`)
    .replace(/<\/head\s*>/i, `${REDESIGN_FLOW_THEME_STYLE}\n</head>`);
}
