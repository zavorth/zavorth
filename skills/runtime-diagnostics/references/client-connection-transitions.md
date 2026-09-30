# Client Connection Transitions

## Classify the client first

- Dashboard or browser client: the user says dashboard, web UI, or browser;
  request metadata shows a browser session.
- Companion node or native client: the user holds the companion app or a node
  client; metadata shows a device or node role.

One physical device can be either. Do not use node-pairing surfaces for a
browser client, or browser-authentication surfaces for a node.

## Observe one fresh retry

Have the client retry once while logs are live. Correlate its client
identifier, mode, platform, address, authentication result, and close code.
Ignore other paired devices.

## Read the first failed transition

| Observation | Meaning | Next move |
| --- | --- | --- |
| No matching attempt reaches the gateway log | Route, DNS, TLS, proxy, or origin problem | Prove the route; leave pairing alone |
| Credential missing or rejected | Authentication failed before pairing | Restore the credential; an empty pending list is expected here |
| Pairing required | Route and authentication both succeeded | Approve the exact pending request |
| Connected, then abnormal close | Authentication and pairing are fine | Preserve them; inspect lifecycle, transport, proxy, reconnect |
| Abnormal close, no connect line before it | The handshake never completed | Inspect the earlier transition; conclude nothing about auth |

## Approval discipline

- Approve by the exact request identifier only — not by its place in a list,
  how recent it is, or who it resembles.
- Re-list immediately before approving: retries can supersede a request.
- A preview of the latest request is a preview; it is not an approval.
- Pairing codes are password-equivalent: the operator copies them outside the
  transcript, they never pass through agent output, and a fresh one is
  generated after any fix or expiry.

## False-success table

Each of these proves exactly one transition; never read it as more:

| Observed | It proves | It does not prove |
| --- | --- | --- |
| A pairing code displayed | Provisioning material exists | The route or authentication |
| An empty pending list | No request right now | Authentication health |
| An approval recorded | One request accepted | That a connection followed |
| A paired-device count | Stored state exists | Liveness |
| One ping or one message | One round trip | Stability |
