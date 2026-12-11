import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { beforeTirzepatideLpHeroDoctorRemoval } from "./fixtures/tirzepatideLpHeroDoctorRemovalDelta";
const path = "client/public/tirzepatide-lp.html";
const html = readFileSync(path, "utf8");
const original = execFileSync("git", ["show", `44eacbc244dc4bd47fa6aab32f893c3edb1441cc:${path}`], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
const delta = JSON.parse(readFileSync("server/fixtures/tirzepatideLpHeroDoctorRemovalDelta.json", "utf8"));
describe("Approved Tirzepatide hero doctor card removal", () => {
  it("removes exactly the single original hero portrait/name/role block and no other bytes", () => {
    expect(original.split(delta.removed)).toHaveLength(2);
    expect(delta.removed).toContain('class="provider-chip team-chip lp-director-chip"');
    expect(delta.removed.match(/<img\b/g)).toHaveLength(1);
    expect(delta.removed).toContain('class="pc-name">Dr. Al-Deek, DO');
    expect(delta.removed).toContain('Co-Founder &amp; Medical Director');
    expect(html).toBe(original.replace(delta.removed, ""));
    expect(beforeTirzepatideLpHeroDoctorRemoval(html)).toBe(original);
    expect(beforeTirzepatideLpHeroDoctorRemoval(original)).toBe(original);
    expect(html).not.toMatch(/lp-director-chip|alt="Dr\. Al-Deek|Jumana/);
  });
  it.each(["\n", "unapproved"])("rejects any additional edit: %j", extra => {
    expect(() => beforeTirzepatideLpHeroDoctorRemoval(html + extra)).toThrow(/Unrecognized/);
    expect(() => beforeTirzepatideLpHeroDoctorRemoval(original + extra)).toThrow(/Unrecognized/);
  });
  it("keeps all executable inline scripts, inline CSS, images outside the removed card and review disclaimer exact", () => {
    for (const pattern of [/<script\b[^>]*>[\s\S]*?<\/script>/g, /<style\b[^>]*>[\s\S]*?<\/style>/g, /<p class="pr-disclaimer"[^>]*>[\s\S]*?<\/p>/g]) {
      expect(original.match(pattern)).not.toBeNull();
      expect(html.match(pattern)).toEqual(original.match(pattern));
    }
    expect(html.match(/<img\b[^>]*>/g)).toEqual(original.replace(delta.removed, "").match(/<img\b[^>]*>/g));
    expect(html).toContain('Certified in both obesity medicine and menopause care.');
    expect(html.match(/class="lp-credential-badge"/g)).toHaveLength(2);
    expect(html).toContain('What&rsquo;s Included');
  });
});
