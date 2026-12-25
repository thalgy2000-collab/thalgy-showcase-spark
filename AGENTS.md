# Architecture decisions
- Keep portfolio chat inference and its official knowledge in the `portfolio-chat` Edge Function; browser code must never call a model provider with a private key.
- Store admin authorization in protected `public.user_roles`; clients cannot assign roles, and collected conversations/events are admin-readable only.
- Instrument static case pages through the built `/portfolio-events.js` entry; share event implementation with the main page to preserve identical privacy rules.
