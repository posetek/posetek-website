export const appStoreUrl = "https://apps.apple.com/app/id6744976472";

export async function appStoreQrImage() {
  const { default: encoder } = await import("qrcode");
  const svg = await encoder.toString(appStoreUrl, { type: "svg", margin: 4, errorCorrectionLevel: "M" });
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
