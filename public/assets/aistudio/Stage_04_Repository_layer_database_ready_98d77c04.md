# My Style Closet - Stage 4: Repository layer (database-ready)

## Mandatory rules
- RULE 1 - Documents only: Work only from the attached documents (read INDEX.md first, then the files it points to). If the documents are not attached in this chat, STOP and ask the user to attach them. Do not invent, add or assume any feature, field, status or workflow that is not in the documents. If something is missing or unclear, ask the user.
- RULE 2 - Regression testing: After this stage, run the complete regression suite (all tests from all earlier stages plus the new ones) following ISO/IEC/IEEE 29119. Report passed / failed / skipped. Fix every failure, including failures in earlier stages, before reporting the stage complete.
- RULE 3 - Fully functional, no limit on prompts: Every feature in this stage must work end to end when the stage finishes (code, API, screens where applicable, and tests), not as a stub. Be as detailed as needed. If the stage is too large for one reply, split it into sub-prompts (for example 5a, 5b, 5c), finish each fully, and ask the user to confirm before continuing.

## Stage Gate
**Stage Gate (mandatory at the end of every stage):**
1. Reference: list the INDEX.md topic, document file and section (and requirement IDs) this stage implements.
2. Code: modular, simple, no clever abstractions; data only through repository interfaces (in-memory until Stage 36).
3. Tests: write unit, API and (where UI exists) end-to-end tests. Run the FULL regression suite (`npm run test:all`), not just new tests. Report totals: passed / failed / skipped, plus any earlier test that now fails.
4. Trace table: Requirement ID -> Test ID -> Result.
5. Stage summary: what was built, files added or changed, tests run, known gaps.
6. Stop and ask: "Stage N complete. Confirm to proceed to Stage N+1?" Do NOT continue until the user replies yes.

## Stage details

**Context:** Lets us build now and add PostgreSQL last.

**Requirement:** A repository interface per entity named exactly as in the DB design, in-memory implementations, and a factory that picks the implementation from config.

**Detailed deliverables:** Repository interfaces and in-memory versions for every entity in the DB design; factory; contract test suite.

**Instruction:** Write one contract test suite per interface, runnable unchanged against PostgreSQL later. Include a stock-decrement method that is safe against two simultaneous buyers (simulate with parallel calls).

**Acceptance criteria (must be fully functional):** All contract tests pass; two parallel stock decrements on the last unit result in exactly one success.

**Documents (read INDEX.md first):** TECH 2.3, 2.4; DB 1
