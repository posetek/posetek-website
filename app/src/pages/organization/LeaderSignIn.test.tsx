import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import LeaderSignIn from "./LeaderSignIn";

vi.mock("../../lib/firebase", () => ({ auth: {} }));

it("offers only email and password at the shared dashboard entry with standard password-manager fields", () => {
  const html = renderToStaticMarkup(<LeaderSignIn />);
  expect(html.match(/<input\b/g)).toHaveLength(2);
  expect(html).toMatch(/<label for="leader-email">Email<\/label><input[^>]+type="email"[^>]+autoComplete="username"/i);
  expect(html).toMatch(/<label for="leader-password">Password<\/label><input[^>]+type="password"[^>]+autoComplete="current-password"/i);
  expect(html).toContain('method="post"');
  expect(html).toContain('type="submit">Sign in</button>');
});
