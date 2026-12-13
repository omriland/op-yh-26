# OP-YH-26 Codex workflow

## Start a session

Before the first implementation task in a chat, ask for the working mode and starting approach in one prompt. Use two questions in the same picker when available. Otherwise accept a reply such as `orchestrator, build now`. Choices already stated in the request count.

- **Working mode**. Orchestrator delegates implementation and uses a separate reviewer. Single chat handles design, implementation, review, and verification in this chat.
- **Start**. Plan first produces a short plan for approval. Build now designs during implementation and proceeds as soon as the behavior is clear.

Suggest **single chat + build now** for a small live-demo change. Suggest **orchestrator + plan first** for changes to sign-in, data, permissions, migrations, shared phone contracts, or multiple dependent flows. Single chat is a good choice for a tightly coupled edit that benefits from one owner.

Keep the selected mode through follow-ups and resumes unless the user changes it. Carry the starting approach through iterations on the same feature. For a distinct feature, ask only about the starting approach when the user has yet to indicate it. Straightforward follow-up tweaks can continue under the current approach. Answer questions and read-only requests directly. If running non-interactively and unable to collect a missing choice, return the choices before editing. An explicit request for a plan is sufficient to start planning.

Delegated agents inherit the parent's choices. Start the assigned work immediately, send open questions to the parent, and keep delegation in the parent chat.

## Design and build

Identify the expected user outcome and the shortest flow that proves it. For **plan first**, summarize the behavior, likely areas of change, and how you will verify it. Flag decisions that affect saved data, permissions, or mobile clients. Wait for the user's approval before implementation. For **build now**, investigate and implement in the same pass. State any meaningful assumption briefly and ask only when the answer would materially change the behavior or scope.

Work from a task branch or worktree. `infra/bootstrap` is production. Use a pull request to deliver to that branch when asked to ship. Keep the user's edits and existing development server intact. Read `PRODUCT.md` and the relevant pages in `design-system-design-instructions/` for UI work. Yahpaz user-facing text is Hebrew and the interface is RTL. Check `docs/platform-parity.md` and the Android and iOS contracts when changing shared tables, RPCs, or edge functions. Test writes belong on an isolated backend or a controlled fixture. The default Supabase project serves production.

## Orchestrator

1. Give each implementer the task intent, acceptance criteria, relevant project conventions, working directory, and files or areas it owns. Start one implementer by default. Start a second in parallel only when it can own an independent slice with disjoint edits. Keep dependent work sequential. The parent owns integration and any shared files.
2. Choose `implementer_fast` (GPT-6.2 Sol, low) for localized changes and `implementer` (GPT-6.2 Sol, medium) for deeper debugging or changes across related files. Give agents current instructions, relevant context, and clear ownership of the working tree. Wait for their results and inspect the combined diff before review.
3. Launch `reviewer` (GPT-6.2 Astra, medium) on the integrated changes. Choose `reviewer_deep` (GPT-6.2 Astra, high) for changes to auth, permissions, migrations, or shared contracts. Give the reviewer the acceptance criteria, base revision, and relevant checks. The reviewer owns test edits, runs the affected end-to-end flow, and reports production-code findings to the parent with file references and observed behavior.
4. Resolve actionable findings, then have the reviewer rerun affected checks on the final state. A clean review ends the loop. Keep the active agent count small and reuse the reviewer for focused rechecks when the client supports it.

Use named roles when the spawn tool accepts them. When it takes model and effort directly, pass the pairs above. If an override requires a fresh agent context, include the selected approach, acceptance criteria, test responsibilities, relevant instructions, and workspace path in the task message. If a configured model is unavailable, select an available Sol implementer and a more capable Astra reviewer. If native delegation or the separate reviewer fails to start, stop or collect any unfinished workers before taking over their edits. Report which part was unavailable and use the single-chat checks to keep the iteration moving.

## Review and test

- Compare the final diff with the agreed behavior. Look for regressions in existing flows, permissions, and persisted data as applicable.
- For changed user or system flows, extend an existing end-to-end scenario or write the smallest automated one that drives the real entry point and checks the observable outcome. Run it. Use the repo's browser runner when present. Otherwise use the available browser automation against the task's Vite server. Keep a repeatable script when the project can run it. Use safe fixtures or browser-intercepted responses if the only live backend is production. Report any mocked boundary and any live flow left unverified.
- For a customer iteration, run the focused end-to-end check and directly affected tests first. Use `npm test -- <test-file>` for focused Vitest checks. Before shipping, run `npm test`, `npm run lint`, and `npm run build`. Run `npm run contrast` when colors change. For tooling-only edits, validate the tooling on its actual entry point.
- Report what changed, which checks passed, and anything blocked or left unverified. Surface blockers early so the user can decide how to use the demo time.
