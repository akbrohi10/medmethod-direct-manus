const references = [
  { url: "https://pubmed.ncbi.nlm.nih.gov/33567185/", text: "Wilding JPH, Batterham RL, Calanna S, et al. Once-Weekly Semaglutide in Adults with Overweight or Obesity. N Engl J Med. 2021;384(11):989-1002." },
  { url: "https://pubmed.ncbi.nlm.nih.gov/36216945/", text: "Garvey WT, Batterham RL, Bhatta M, et al. Two-year effects of semaglutide in adults with overweight or obesity: the STEP 5 trial. Nat Med. 2022;28(10):2083-2091." },
  { url: "https://pubmed.ncbi.nlm.nih.gov/35441470/", text: "Wilding JPH, Batterham RL, Davies M, et al. Weight regain and cardiometabolic effects after withdrawal of semaglutide: the STEP 1 trial extension. Diabetes Obes Metab. 2022;24(8):1553-1564." },
] as const;

/** Adapt only the requested science section; uploaded source bytes are untouched. */
export function applyRedesignSemaglutideScience(html: string): string {
  const start = html.indexOf('<section class="science">');
  const end = html.indexOf("</section>", start);
  if (start < 0 || end < start) throw new Error("Semaglutide science section is missing");
  const original = html.slice(start, end + "</section>".length);
  const studyStart = original.indexOf('<h3 class="studies-title">');
  const studyEnd = original.indexOf('<div class="mid-cta">', studyStart);
  const refsStart = original.indexOf('<div class="refs">');
  if (studyStart < 0 || studyEnd < 0 || refsStart < 0) throw new Error("Semaglutide science boundaries changed");
  const icons = Array.from(original.matchAll(/<span class="s-icon">[\s\S]*?<\/span>/g), match => match[0]);
  if (icons.length !== 3) throw new Error("Semaglutide science icon count changed");
  const cards = [
    { title: "Weight Loss", figure: "14.9%", copy: "Average body weight reduction over 68 weeks on semaglutide 2.4 mg weekly versus 2.4% on placebo, in 1,961 adults with obesity or overweight.", ref: "STEP 1, NEJM 2021" },
    { title: "Long-Term Weight Reduction", figure: "15.2%", copy: "Average weight reduction at 2 years (104 weeks) on semaglutide versus 2.6% on placebo.", ref: "STEP 5, Nature Medicine 2022" },
    { title: "After Stopping Treatment", figure: "About ⅔", copy: "One year after stopping treatment, participants regained about two-thirds of the weight they had lost.", ref: "STEP 1 extension, Diabetes Obes Metab 2022" },
  ];
  const studies = '<h3 class="studies-title"><span class="accent">Studies examine</span> Semaglutide’s role in:</h3>\n<div class="study-grid">\n' + cards.map((card, i) => `<article class="study">\n${icons[i]}\n<h3>${card.title}</h3>\n<div class="pct">${card.figure}</div>\n<p>${card.copy}</p>\n<div class="ref">Ref: ${card.ref}</div>\n</article>`).join("\n") + "\n</div>\n";
  let section = original.slice(0, studyStart) + studies + original.slice(studyEnd);
  section = section.replace("Semaglutide is one of the most studied weight-loss medications, with large trials on weight loss, keeping weight off and heart health.<sup>1–3</sup>", "Clinical trials have studied weight reduction during treatment and what happens after treatment stops.<sup>1–3</sup>");
  const refAt = section.indexOf('<div class="refs">');
  const refEnd = section.indexOf("</div>", refAt);
  section = section.slice(0, refAt) + '<div class="refs">\n<p><strong>References:</strong></p>\n' + references.map((ref, i) => `<p>${i + 1}. <a href="${ref.url}" target="_blank" rel="noopener noreferrer" data-mmd-redesign-science="approved">${ref.text}</a></p>`).join("\n") + '\n<p>These trials studied FDA-approved semaglutide injection. Compounded semaglutide was not evaluated in these trials. Individual results vary.</p>\n</div>' + section.slice(refEnd + "</div>".length);
  let result = html.slice(0, start) + section + html.slice(end + "</section>".length);
  const localGuard = '    if (target.origin === location.origin && target.pathname.indexOf("/redesign/") === 0) return;';
  const allowance = '    if (link.getAttribute("data-mmd-redesign-science") === "approved" && ' + JSON.stringify(references.map(ref => ref.url)) + '.indexOf(target.href) !== -1) return;\n';
  if (result.includes(localGuard)) result = result.replace(localGuard, allowance + localGuard);
  return result;
}
