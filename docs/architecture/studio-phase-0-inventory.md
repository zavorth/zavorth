# Zavorth Studio - Phase 0: inventory and shared contracts

Date: 2026-10-23
Status: shared contracts, registry, and the first authenticated Canvas design vertical slice are implemented through the Gateway and Desktop. Cross-format collaboration remains incomplete.

## Goal

Define shared vocabulary for Studio spaces, content items, contextual targets,
assets, threads, revisions, proposals, sharing, and surface modules. This phase
does not replace existing services or create a new editor. It gives later Docs,
Slides, charts, dashboards, apps, Design, Motion, and Dev work a common contract
to connect to the Zavorth harness.

## Existing capability inventory

| Existing capability | Inspected code | Role in the Studio |
| --- | --- | --- |
| Artifact tree and mutations | `src/domain/surface/application/contracts/artifact/ArtifactTreeContract.ts`, `ArtifactMutationContract.ts` | Existing structured content and operations. The shared proposal envelope does not force every format into an artifact tree. |
| Docs and Slides renderers | `src/domain/surface/application/renderers/DocArtifactRenderer.ts`, `DeckArtifactRenderer.ts` | Existing renderers that future surface modules can register. |
| Visual selection | `src/services/design/DesignSelectionBridge.ts`, `src/contracts/design/DesignSelectionContract.ts` | Existing Canvas selection; a future adapter can translate it into a `StudioContextTarget`. |
| Design comments | `src/services/design/DesignCommentService.ts`, `src/domain/ecosystem/application/contracts/DesignSelectionContract.ts` | Existing anchored comment flow to preserve while Studio threads expand to more formats. |
| Collaboration | `src/services/collab/HocuspocusCollabServer.ts`, `src/services/collab/YjsSqlitePersistenceAdapter.ts` | Existing live synchronization and presence; not a navigable revision history. |
| Composer context | `src/domain/surface/application/services/compose/ComposerContextService.ts`, `src/contracts/WebComposer.ts` | Existing file/artifact context. Studio adds an explicit item, revision, and locator reference. |
| Source extraction | `src/services/SourceDocumentExtractionService.ts` | Existing extraction pipeline for sources; Phase 0 does not duplicate it. |
| Canvas sharing | `src/services/design/CanvasShareLinkService.ts`, `src/domain/ecosystem/application/contracts/CanvasShareLinkContract.ts` | Existing session/variant sharing to retain. |
| General sharing | `src/services/sharing/ShareLinkGatewayService.ts` | Existing links for sessions, transcripts, and artifacts; future adapters can map Studio resource references to it. |
| Studio/Workbench | `apps/zavorth-desktop/src/app/right-sidebar/studio/StudioPane.tsx`, `apps/zavorth-desktop/src/store/studio.ts` | Existing Studio surface. Shared shell and UI integration belong to later phases. |

## Contracts added

`src/domain/studio` now defines:

- `StudioSpace`: project identity and owner.
- `StudioItem`: stable identity, extensible `contentType`, title, state, permissions, and current revision.
- `StudioPermissionGrant`: actor/group subject and explicit role; authorization enforcement remains in the owning service boundary.
- `StudioRevision`: immutable sequence, parent, opaque snapshot reference, content digest, and author.
- `StudioContextTarget`: space, item, revision, and an optional module-owned locator for a block, range, component, or other target.
- `StudioAsset`: metadata, origin, digest, opaque storage reference, and typed extraction lifecycle. It exposes no local path or storage vendor.
- `StudioThread` and `StudioThreadMessage`: discussion anchored to an item revision and locator, with explicit `located`/`unlocated` state, a validated loss/reanchor history, and per-actor reactions. An unlocated thread retains its last known locator until explicitly reanchored.
- `StudioProposal` and `StudioProposalOperation`: proposed changes with a base revision and format-owned operations; status includes `changes-requested`.
- `StudioProposalDecision`: accept all, accept selected operations, reject, or request changes with required feedback, against an expected revision.
- `StudioShareRequest` and `StudioShareRecord`: resource, audience, permission, expiry, and revocation state; scope includes immutable published previews.
- `StudioActivity`: attributed, timestamped product events linked to a Space and optionally an Item, locator, and related entities.
- `StudioSurfaceDescriptor`: content types and capabilities declared by a surface module.
- `StudioAgentContextRequest`: user instruction, target, selected source assets, and optional thread for the existing harness.
- `StudioSurfaceModulePort`: format-owned open, context resolution, operation validation, and review-model seams.

Zod validates external shapes. An operation payload remains `unknown` by design:
the owning module must parse and validate its payload before it can render or
apply it. This keeps the core extensible without pretending to understand every
future format.

## Surface registry behavior

`StudioSurfaceRegistry` maps each `contentType` to a module port and its
descriptor. A module declares `open` and may declare `agent-context`, `proposal`,
and `proposal-review`. The registry checks that every declared capability has
its handler before registration. Proposal creation and review are declared as a
pair. Comments use the shared target contract; sharing uses the shared resource
contract and backend services. The registry rejects malformed descriptors,
duplicate module ids, and duplicate content types. A missing module or
capability produces a typed error; no editor or capability is selected as an
implicit fallback.

The Canvas module registers `artifact.design` and opens an exact persisted
attempt. Authenticated users can create and list their own Studio designs; old
Canvas sessions without Studio ownership metadata are not exposed. The module
resolves whole-document and selected-node context, validates ArtifactTree
mutations, creates a before/after review model, applies accepted operations as
new attempts, and detects stale revisions. Studio preview links use the
existing Canvas share-link service. The legacy Desktop artifact registry
continues to open its own generated artifacts separately.

## Integration path

1. Navigation resolves `StudioItem.contentType` through the registry and opens its owning module.
2. The module translates local selection into `StudioContextTarget`, including the revision being viewed.
3. An adapter checks authorization, then resolves only the target, thread, and source assets the person selected before building harness context.
4. The agent returns a `StudioProposal`; the owning module validates each operation and builds a review model suited to its format.
5. The decision checks the expected revision. A concurrent edit makes the proposal stale instead of silently overwriting newer content.
6. A sharing adapter maps `StudioShareRequest` to existing link services while keeping authorization and receipts on the server.
7. Yjs/Hocuspocus remains responsible for live synchronization and presence. Studio snapshots remain the durable, navigable history.

## Phase boundary

The shared-contract phase is complete. The first Canvas slice adds persisted
attempts, proposal storage, Gateway actions, and Desktop entry points. This does
not imply that the entire Studio product is complete: Docs and Slides adapters,
Studio threads and comments, asset extraction, identified-user sharing, and
Dashboard parity are still open work.

## Acceptance status

The Canvas format now has authenticated create/list/open, whole-document or
selected-node context, proposal creation from both the agent tool and direct
user edits, review, explicit accept/reject/request-changes decisions, persisted
revision application, and immutable preview sharing. `@Zavorth` receives a
short-lived one-time capability that can create a proposal but cannot apply it.
The Desktop polls the proposal queue and renders the before/after review model.
This is a Canvas first slice, not cross-format collaboration: Studio comments,
reactions, extracted assets, identified-user grants, Docs/Slides adapters, and
Dashboard parity remain open work. The current implementation boundary is limited to the Canvas design surface.

## Verification

Focused tests in `tests/domain/studio` cover schema invariants, preview sharing,
request-changes, anchor loss, asset extraction, reactions, registry collisions,
missing handlers, and unsupported capabilities. Repository-wide typecheck and
lint are separate gates; failures elsewhere must be reported separately.
