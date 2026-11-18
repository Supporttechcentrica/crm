# ADR 0007: MFA deferred

- Status: Accepted
- Date: 2026-11-18
- Owner: Project owner

## Context

The owner decided to defer MFA. The current frontend must not present or imply
an MFA capability. A prior sanitized `/auth/me` field-presence check detected
a key containing `mfa`, but its name and type were not recorded. That metadata
does not prove an MFA policy, challenge, or enforcement exists.

## Decision

Do not implement MFA UI, adapter operations, routes, configuration, or
client-side enforcement until the owner schedules the work and the backend
provides a verified contract. Keep password login, `/auth/me`, and logout
working through `AuthAdapter`; the adapter factory must continue to select only
`RealAuthAdapter` in production.

When reinstated, the work must include:

- A server-backed login challenge and verification flow.
- Authenticator enrollment and confirmation.
- One-time recovery codes, recovery and rotation behavior.
- Step-up challenges for sensitive actions, with server-side enforcement.

## Risk and interim control proposal

Without step-up, a stolen active session can perform any action allowed by the
user's server-side role. Period reopen, bank-detail changes, and user
management should require step-up when MFA is implemented. Until then, propose
password re-entry plus server-side authorization and audit logging as interim
controls. This ADR documents the proposal only; it does not implement it.

## Consequences

MFA remains deferred, not complete. An MFA-named response property is treated
as unverified metadata and is not used to claim enforcement. The owner must
record a phase/date before implementation resumes.
