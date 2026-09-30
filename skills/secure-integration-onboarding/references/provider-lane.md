# Provider Lane

Order of work for connecting one model provider.

1. Read current state: the provider list, the model list for the agent in
   question, and the provider block of config ("not found" is normal before
   first setup).
2. Read the schema for the provider surface; confirm the exact credential
   field name for API-key providers.
3. Follow the auth contract decided up front:
   - API-key providers: the operator stages the key in a file readable only
     by its owner or an environment variable; register it as a vault entry;
     point the credential field at the entry. Validate the registration with
     the surface's dry run when one is offered, then commit it.
   - Login-based providers (subscription or OAuth-style): use the provider's
     login flow through the corresponding command. Do not create an API-key
     field for them.
4. Verify the owning package for the provider's runtime before the proof
   (zavorth package); enable or install it now so the probe does not stall on
   it later.
5. To change a default model route, use the default-selection surface that
   live-tests the route before saving, when one exists; do not change
   defaults with raw config writes.
6. Prove with an exact-string probe: ask for a specific marker string and
   expect exactly that string in the reply. Record the model identifier and
   how long the probe took.
   - If the probe reports the provider runtime unavailable, install or enable
     the owning package, let the operator restart the runtime, and re-probe
     once.
7. On failure, report the exact error and the next command to try.
