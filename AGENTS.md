# Repository instructions

## Ownership and acceptance

- Simoder Base is the mandatory bridge mod between Simoder's low-level host operations and mods. It owns mod-facing APIs, interfaces, UI abstraction, lifecycle/task helpers, always-on mod/region management, UI for mods and common modules.
- Do not add game-scene or gameplay modifications, and do not duplicate low-level host operations owned by Simoder or add a second copy of an existing Base helper. Route a missing lower-layer capability to the Orchestrator with evidence.
- Every implementation receives an independent nonauthor audit before acceptance. The auditor owns the finding registry/verdict; implementers may rebut with evidence. Technical deadlocks go to the Orchestrator (unless it authored the audited scope, then a nonauthor auditor or the Product Owner decides). Every `MUST` must be fixed or explicitly excepted by the Product Owner and every `SHOULD` needs a recorded disposition. No self-audit or silent findings.
- Keep files/functions single-responsibility, document every function in the repository's language convention, and add tests for contracts, error paths and performance-sensitive behavior. Follow the workspace rules, DoD and boundary contract.
- For delegated children, the workspace `simoder-delegation` contract takes precedence over the multi-phase continuous-implementation section below: deliver one assigned phase only, do not self-schedule full gates or live integration, and leave stage-wide verification to the Orchestrator. The independent audit before acceptance remains required.

## Continuous implementation and final audit

- Work autonomously in large coherent increments until the requested objective is implemented. Continue within the same active task across internal fixes and context continuations; do not end a turn merely to report progress or because an investigation is difficult. Send concise progress updates while work continues.
- Integrate implementation and migration in the owning repositories. Use focused checks when needed to unblock or assess changed risk; defer the full applicable build, regression suite and independent implementation audit until the large implementation boundary. An audit is not a substitute for completing implementation.
- Continue authorized independent work when part of the task needs input or is blocked. Stop only for an explicit stop, a genuine blocker that prevents further meaningful work, or a required decision or permission; preserve state and report the specific boundary. Never bypass access restrictions or rejected approvals.
- Preserve failures and unverified outcomes. After implementation, run the applicable integrated verification and arrange an independent final audit; address findings and repeat affected checks. Human acceptance and explicit permissions remain in force where required.

## Finish the requested objective

- Continue the same authorized task through implementation, integration, fixes and required verification until the user's full objective is met. A status update, a small successful change, elapsed time, context continuation, difficult investigation, individual test failure or completion of one component is not a reason to end work.
- If one path is blocked or awaits input or approval, ask only for what is necessary and continue all other meaningful authorized work. An approval rejection applies to that action: do not bypass it, and pursue independent work. Stop only for an explicit user stop or when no meaningful authorized action remains without the required input, permission or external change.
- Judge completion against the original requirements and actual integration evidence. Do not replace the requested end state with a narrower prototype, isolated fixture, passing component test or report. Preserve failures and distinguish unverified behavior.
- Use progress messages during ongoing work; a final response is not a substitute for continuing. Existing higher-priority instructions, significant architecture approval, security boundaries and external-action permissions remain in force.
