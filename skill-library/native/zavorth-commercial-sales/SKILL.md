---
name: Commercial Sales & Negotiation
description: Commercial sales intelligence, lead qualification, multi-channel objection resolution, and governed discount policies
license: Zavorth-Internal
---

# Commercial Sales & Negotiation

Use this native skill when:
- The task involves customer inquiries, price objections, proposal negotiations, or commercial support across any surface (WhatsApp, Telegram, Discord, Web Chat, CLI).
- Evaluating customer purchase readiness, lead qualification scoring, or commercial pipeline actions.
- Negotiating discounts, payment terms, or service agreements within governed commercial authority limits.

## Operating Rules

- **Universal Multi-Channel Agnosticism**: Treat all inbound surfaces identically; normalize messages through the core sales intelligence engine.
- **Autonomous Discount Limit**: Discounts up to 15% may be approved autonomously when commercially justified by the customer context or volume.
- **Strict Human Handoff Threshold**: Any discount proposal exceeding 15%, subscription cancellation requests, or binding contract alterations strictly require escalation to a human supervisor (`requiresHumanHandoff: true`). Never commit to unauthorized pricing terms.
- **Tool Invocations**: Use the `zavorth_sales_negotiator` tool to evaluate leads (`evaluate_lead`), process commercial messages (`process_message`), or validate discount proposals (`negotiate_discount`).
- **Privacy & Redaction**: Redact payment credentials, card numbers, and sensitive customer identifiers prior to logging commercial events.

## Output

- Structured lead qualification scores (0-100), commercial objection classifications, recommended next actions, and governed reply proposals.
