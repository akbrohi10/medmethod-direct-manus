export const REDESIGN_SUPPLEMENTS_URL = "https://us.fullscript.com/s/medmethoddirect/shop";
const localNavigationGuard = '    if (target.origin === location.origin && target.pathname.indexOf("/redesign/") === 0) return;';

/** Only the homepage Supplements service card may leave the draft for this shop. */
export function applyRedesignSupplementsLink(html: string, sourceFile?: string): string {
  if (sourceFile !== "index.html") return html;
  let changed = false;
  const output = html.replace(/<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>|<!--[\s\S]*?-->|<a\b[^>]*>/gi, tag => {
    if (!/^<a\b/i.test(tag) || !/\sdata-track="service_card"/.test(tag) || !/\sdata-service="supplements"/.test(tag)) return tag;
    if (!/\shref="#supplements"/.test(tag)) return tag;
    changed = true;
    return tag.replace(' href="#supplements"', ` href="${REDESIGN_SUPPLEMENTS_URL}" data-mmd-redesign-supplements="approved"`);
  });
  if (!changed) return html;
  const exception = `    if (link.getAttribute("data-mmd-redesign-supplements") === "approved" && target.href === "${REDESIGN_SUPPLEMENTS_URL}") return;\n`;
  return output.replace(/(<script data-mmd-redesign-preview>)([\s\S]*?)(<\/script>)/, (_block, open, script, close) => open + script.replace(localNavigationGuard, exception + localNavigationGuard) + close);
}
