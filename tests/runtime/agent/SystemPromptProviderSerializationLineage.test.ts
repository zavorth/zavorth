import { createHash } from "node:crypto";

import { prepareProviderPrompt } from "../../../apps/zavorth-cockpit/src/agents/embedded-agent-runner/provider-prompt-serialization.js";

describe("provider prompt serialization lineage", () => {
  it("retains distinct stable-payload and encoded-wire identities in one preparation", () => {
    const payload = {
      instructions: "private system prompt text",
      input: [{ role: "user", content: "private user text" }],
    };

    const stable = prepareProviderPrompt({ payload, encode: false });
    const wire = prepareProviderPrompt({ payload, encode: true });

    expect(wire.payloadDigest).toBe(stable.digest);
    expect(wire.payloadByteWeight).toBe(stable.byteWeight);
    expect(wire.encoded).toBeDefined();
    expect(wire.digest).toBe(
      createHash("sha256").update(wire.encoded!.body).digest("hex"),
    );
    expect(wire.digest).not.toBe(stable.digest);
    expect(
      JSON.stringify({
        payloadDigest: wire.payloadDigest,
        payloadByteWeight: wire.payloadByteWeight,
        digest: wire.digest,
        byteWeight: wire.byteWeight,
      }),
    ).not.toMatch(/private system prompt text|private user text/u);
  });
});
