import { TIRZEPATIDE_LP_PLANS } from "../shared/tirzepatideLpPlans";

// Tokenize tags with quoted attributes intact, so marker-looking strings inside
// attributes/comments cannot be mistaken for standalone text elements.
const HTML_TOKEN = /<!--[\s\S]*?(?:-->|$)|<![^>]*>|<\/?[a-z][^>"']*(?:"[^"]*"[^>"']*|'[^']*'[^>"']*)*>/gi;
const ATTRIBUTE = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const RAW_TEXT = new Set(["script", "style", "textarea", "title"]);
const PROTECTED_TREE = new Set(["svg", "math", "template"]);

function markerLabel(attributes: string): string | undefined {
  const markers = Array.from(attributes.matchAll(ATTRIBUTE)).filter(attribute =>
    ["data-lp-price", "data-lp-billed"].includes(attribute[1].toLowerCase()),
  );
  if (markers.length !== 1) return;
  const [attribute] = markers;
  const key = attribute[2] ?? attribute[3] ?? attribute[4];
  if (key !== "monthly" && key !== "quarter") return;
  const price = TIRZEPATIDE_LP_PLANS[key].price;
  // Match the landing page's shortMoney formatter, without quoting shipping.
  const dollars = "$" + price.toLocaleString("en-US", {
    minimumFractionDigits: price % 1 ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return attribute[1].toLowerCase() === "data-lp-billed"
    ? `Billed ${dollars} + shipping at checkout`
    : dollars;
}

/** Fill only known, text-only price/billed spans and strong elements before JS. */
export function renderTirzepatideLpPriceHtml(html: string): string {
  const tokens = new RegExp(HTML_TOKEN.source, HTML_TOKEN.flags);
  const protectedTrees: string[] = [];
  const pieces: string[] = [];
  let copiedThrough = 0;
  let token: RegExpExecArray | null;
  while ((token = tokens.exec(html))) {
    const tag = token[0].match(/^<(\/?)([a-z][a-z0-9:-]*)\b([\s\S]*?)>$/i);
    if (!tag) continue;
    const [, closing, rawName, attributes] = tag;
    const name = rawName.toLowerCase();
    if (!closing && RAW_TEXT.has(name)) {
      const end = new RegExp(`</${name}\\s*>`, "gi");
      end.lastIndex = tokens.lastIndex;
      const close = end.exec(html);
      tokens.lastIndex = close ? end.lastIndex : html.length;
      continue;
    }
    if (PROTECTED_TREE.has(name)) {
      if (closing) {
        if (protectedTrees.at(-1) === name) protectedTrees.pop();
      } else if (!/\/\s*>$/.test(token[0])) {
        protectedTrees.push(name);
      }
      continue;
    }
    if (protectedTrees.length || closing || !["span", "strong"].includes(name)) continue;
    const label = markerLabel(attributes);
    if (label === undefined) continue;
    const textStart = tokens.lastIndex;
    const textEnd = html.indexOf("<", textStart);
    if (textEnd === -1 || !new RegExp(`^</${name}\\s*>`, "i").test(html.slice(textEnd))) continue;
    pieces.push(html.slice(copiedThrough, textStart), label);
    copiedThrough = textEnd;
    // Keep closing tags, attributes and every non-marker byte untouched. In
    // particular, sumPlanPrice is dynamic selected-plan state, not a marker.
    tokens.lastIndex = textEnd;
  }
  return pieces.length ? pieces.join("") + html.slice(copiedThrough) : html;
}
