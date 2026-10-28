/**
 * TwiML generation for the voice webhook — the only Twilio markup this
 * plugin emits. Two honest answers exist: bridge the caller into the
 * duplex voice engine (<Connect><Stream>), or refuse the call (<Reject>).
 */

/**
 * Escape a value placed inside an XML attribute. Entities are built from
 * the unicode-escaped ampersand so the source stays unambiguous.
 */
export function escapeXmlAttributeValue(value: string): string {
  return String(value)
    .replace(/&/g, '\u0026amp;')
    .replace(/</g, '\u0026lt;')
    .replace(/>/g, '\u0026gt;')
    .replace(/"/g, '\u0026quot;')
    .replace(/'/g, '\u0026apos;');
}

/**
 * The answer webhook TwiML: connect the caller's audio to the media stream
 * WebSocket (`wss://<host>/channels/twilio/media`), which feeds the duplex
 * voice engine.
 */
export function buildConnectStreamTwiml(mediaStreamUrl: string): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    `<Response><Connect><Stream url="${escapeXmlAttributeValue(mediaStreamUrl)}" /></Connect></Response>`
  );
}

/**
 * The refusal TwiML: reject the call without bridging. Used when the
 * channel policy (allowlist) does not admit the caller — a phone call is
 * a governed session, an unauthorized caller never reaches the spine.
 */
export function buildRejectTwiml(): string {
  return '<?xml version="1.0" encoding="UTF-8"?><Response><Reject /></Response>';
}
