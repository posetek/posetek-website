import type { IssuedAccessLink } from "../src/lib/access-link-issuer";
export { accessPurposeLabel, refreshAfterIssued } from "../src/lib/access-link-issuer.ts";

// Copied examples open only the demo, never a live reset form.
export function accessLinkText(link: IssuedAccessLink, kind: "link" | "code" | "instructions") {
  if (kind === "code") return link.code;
  if (kind === "link") return link.activationUrl;
  return "PoseTek demo · Sample recovery for " + link.email + "\n" + link.activationUrl;
}
