# My Style Closet - Stage 1: Master rules and document indexing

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

**Context:** Set the working rules for the whole build and connect it to the documentation.

**Requirement:** Read INDEX.md first, then only the files it points to. Rules: modular folders per feature, simple code, repository pattern, database at the end, ISO/IEC/IEEE 29119 testing, regression after every stage. Create `docs/TRACEABILITY.md` listing every requirement ID (CUS, SEL, TAI, ADM, G) with an empty test column.

**Detailed deliverables:** DOC-INDEX summary; TRACEABILITY.md with every requirement ID (CUS, SEL, TAI, ADM, G1-G5) and an empty test column; list of conflicts or gaps found.

**Instruction:** No application code. Flag any conflict or gap between documents. Use the status names exactly as in INDEX.md section 4.

**Acceptance criteria (must be fully functional):** Every requirement ID in the PRD appears in TRACEABILITY.md exactly once; gaps are listed for the user to decide.

**Documents (read INDEX.md first):** INDEX.md; PRD 1-7
