const approvedPages = new Set(["hormone-therapy.html", "menopause.html"]);

/** Keep uploaded originals intact; replace only the approved Reserve section card. */
export function replaceRedesignReserveForm(html: string, sourceFile?: string): string {
  if (!sourceFile || !approvedPages.has(sourceFile)) return html;
  const track = sourceFile.slice(0, -5);
  const pair = new RegExp(`(<a\\b[^>]*data-track="${track}_book"[^>]*>[^<]*<\\/a>\\s*<a\\b[^>]*data-track="${track}_call"[^>]*>[^<]*<\\/a>)`).exec(html)?.[1];
  if (!pair) return html;
  return html.replace(/<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>|<!--[\s\S]*?-->|<section\b[^>]*\bid="book"[^>]*>[\s\S]*?<\/section\s*>/gi, section => {
    if (!/^<section\b/i.test(section)) return section;
    const start = section.indexOf(`  <div class="sv-card">\n    <form class="sv-form" id="sv-form" novalidate data-service="${track}">`);
    const tail = "\n</div></section>";
    if (start === -1 || !section.endsWith(tail)) return section;
    const card = section.slice(start, -tail.length);
    if (!card.endsWith("\n  </div>") || (card.match(/<form\b/g) || []).length !== 1) return section;
    const actions = `  <div class="sv-btns" data-mmd-redesign-reserve-actions style="flex-direction:column;align-items:flex-start">${pair}</div>`;
    return section.slice(0, start) + actions + tail;
  });
}
