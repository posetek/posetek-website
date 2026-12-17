import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import QRCode from "qrcode";
import PlayerAppPrompt from "./PlayerAppPrompt";
import { appStoreQrImage } from "./player-app-store";

describe("player app download after invitation", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([true, false])("keeps the web option and only reminds new accounts to verify (created=%s)", accountCreated => {
    const html = renderToStaticMarkup(<PlayerAppPrompt accountCreated={accountCreated} onContinue={vi.fn()} />);
    expect(html).toContain(accountCreated ? "Account created" : "Signed in");
    expect(html.includes("verification email")).toBe(accountCreated);
    expect(html.includes("player code again")).toBe(accountCreated);
    expect(html).toContain("same email and password");
    expect(html).toContain('href="https://apps.apple.com/app/id6744976472"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain("Continue on the web");
  });

  it("encodes just the public App Store URL locally for desktop signup", async () => {
    const encode = vi.spyOn(QRCode, "toString");
    const qr = await appStoreQrImage();
    expect(encode).toHaveBeenCalledWith("https://apps.apple.com/app/id6744976472", expect.objectContaining({ type: "svg", margin: 4 }));
    expect(qr).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
  });
});
