// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { userProfileAvatarUrl } from "../ProfileAvatarUrlResolver.ts";

describe("Sovereign User Profile Avatar Url Resolver", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("builds scoped cache-busted avatar URLs", () => {
    vi.stubGlobal("location", { href: "https://gateway.example.test/control/profile" });

    const localAvatarUrl = userProfileAvatarUrl(
      "wss://gateway.example.test/control",
      "profile/1",
      42,
      "/control",
    );
    expect(localAvatarUrl).toBe(
      "https://gateway.example.test/control/api/users/profile%2F1/avatar?v=42",
    );

    const remoteAvatarUrl = userProfileAvatarUrl(
      "wss://remote.example.test",
      "profile-1",
      "content-hash-png",
    );
    expect(remoteAvatarUrl).toBe(
      "https://remote.example.test/api/users/profile-1/avatar?v=content-hash-png",
    );
  });
});
