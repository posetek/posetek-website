export const appStoreUrl = "https://apps.apple.com/app/id6744976472";
export const appliedSoccerLabsId = "eBzPe2x5lCSY1iCT4o5M";

// Carry the full-page offer across the sign-in document boundary for this account only.
export const continuedOnWebKey = "posetek:app-offer:continued";

export async function appStoreQrImage() {
  const { default: encoder } = await import("qrcode");
  const svg = await encoder.toString(appStoreUrl, { type: "svg", margin: 4, errorCorrectionLevel: "M" });
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
