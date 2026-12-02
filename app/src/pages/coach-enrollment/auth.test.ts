import { beforeEach, expect, it, vi } from "vitest";

const firebase = vi.hoisted(() => ({
  auth: { currentUser: { uid: "already-on-device" } as { uid: string } | null, authStateReady: vi.fn() },
  create: vi.fn(), signIn: vi.fn(), token: vi.fn(),
}));
vi.mock("firebase/app", () => ({ getApps: () => [], initializeApp: () => ({}) }));
vi.mock("firebase/auth", () => ({
  initializeAuth: () => firebase.auth, getAuth: () => firebase.auth,
  indexedDBLocalPersistence: {}, browserLocalPersistence: {}, browserSessionPersistence: {},
  createUserWithEmailAndPassword: firebase.create, signInWithEmailAndPassword: firebase.signIn, getIdToken: firebase.token,
}));
import { authenticateCoach } from "./auth";

beforeEach(() => {
  vi.resetAllMocks();
  firebase.auth.currentUser = { uid: "already-on-device" };
  firebase.token.mockResolvedValue("synthetic-token");
});

it("uses the coach's explicit existing login instead of the account restored on the device", async () => {
  firebase.signIn.mockImplementation(async () => {
    const user = { uid: "invited-existing-coach" };
    firebase.auth.currentUser = user;
    return { user };
  });
  const session = await authenticateCoach("existing", " coach@example.test ", "synthetic-password");
  expect(firebase.signIn).toHaveBeenCalledWith(firebase.auth, "coach@example.test", "synthetic-password");
  expect(firebase.create).not.toHaveBeenCalled();
  expect(session.isCurrent()).toBe(true);
  firebase.auth.currentUser = { uid: "another" };
  expect(session.isCurrent()).toBe(false);
});

it("requires an explicit sign-in after a new-account attempt finds an existing email", async () => {
  const collision = { code: "auth/email-already-in-use" };
  firebase.create.mockRejectedValue(collision);
  await expect(authenticateCoach("create", "coach@example.test", "attempted-password")).rejects.toEqual(collision);
  expect(firebase.signIn).not.toHaveBeenCalled();
  expect(firebase.token).not.toHaveBeenCalled();
});

it("rejects an account change before returning a credential for the invitation", async () => {
  firebase.signIn.mockResolvedValue({ user: { uid: "intended" } });
  await expect(authenticateCoach("existing", "coach@example.test", "synthetic-password")).rejects.toThrow("signed-in account changed");
});
