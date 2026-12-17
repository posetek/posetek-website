// Private readers can open from one file with all network access disabled.
// Register the same typefaces as the site directly from their bundled bytes.
import manrope from "../../../../fieldkit/assets/manrope-600.ttf?inline";
import manropeBold from "../../../../fieldkit/assets/manrope-800.ttf?inline";
import montagu from "../../../../fieldkit/assets/montagu-slab-700.ttf?inline";

export function registerReaderFonts() {
  if (!("FontFace" in window) || !document.fonts) return;

  for (const [family, weight, asset] of [
    ["Manrope", "400 650", manrope],
    ["Manrope", "700 900", manropeBold],
    ["Montagu Slab", "700 900", montagu],
  ]) {
    const bytes = Uint8Array.from(atob(asset.slice(asset.indexOf(",") + 1)), ch => ch.charCodeAt(0));
    document.fonts.add(new FontFace(family, bytes, { weight, display: "swap" }));
  }
}
