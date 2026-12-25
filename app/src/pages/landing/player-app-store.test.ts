import { afterEach, describe, expect, it, vi } from "vitest";
import QRCode from "qrcode";
import { appStoreQrImage } from "./player-app-store";

describe("player app download", () => {
  afterEach(() => vi.restoreAllMocks());

  it("encodes just the public App Store URL locally for desktop Stats", async () => {
    const encode = vi.spyOn(QRCode, "toString");
    const qr = await appStoreQrImage();
    expect(encode).toHaveBeenCalledWith("https://apps.apple.com/app/id6744976472", expect.objectContaining({ type: "svg", margin: 4 }));
    expect(qr).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
  });
});
