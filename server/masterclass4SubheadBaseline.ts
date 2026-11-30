export const V4_SUBHEAD_PATH = "client/src/pages/Masterclass4.tsx";
export const V4_OLD_SUBHEAD = "              Understand why it's happening — how your estrogen levels have everything to do with it — and what actually helps. Watch the free video now.\n";
export const V4_NEW_SUBHEAD = "              Is hormone therapy right for you?\n";

/** Test-only inverse: preserve frozen historical assertions through one exact approved copy edit. */
export function beforeMasterclass4Subhead(path: string, source: string): string {
  if (path !== V4_SUBHEAD_PATH) return source;
  if (!source.includes("Is hormone therapy right for you?")) return source;
  if (source.split(V4_NEW_SUBHEAD).length !== 2 || source.includes(V4_OLD_SUBHEAD)) {
    throw new Error("V4 subhead inverse requires the exact approved line once");
  }
  return source.replace(V4_NEW_SUBHEAD, V4_OLD_SUBHEAD);
}
