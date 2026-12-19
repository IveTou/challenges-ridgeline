# Initial Setup

## Project bootstrap

Create a node.js project skeleton with
- git initialized
- package.json with type: module
- dependencies: zod; dev: typescript, tsx, @types/node, express
- tsconfig.json with target ES2022, module and moduleResolution NodeNext, strict, esModuleInterop, skipLibCheck and forceConsistenceCasingInFileNames true, outDir dist, roodDir src, include ["src"]
- scripts: npm: dev = "tsx src/index.ts", cli = "tsx/cli.ts"; test = "node --import tsx --test /"src"/**/*.test.ts"; typecheck = "tsc --noEmit"
-  .gitignore covering node_modules, .env, .env.*, dist
DO NOTE create any file in src/. 
At the end, run npm run typecheck to confirm if it's valid


## Agent Instructions

Create a permanent cursor rules (.cursor/rules/instructions.mdc, alwaysApply)  for this repository

It must be the memory injected into every conversation; keep it SHORT and FACTUAL. Sections:
- Stack: Node 22 LTS; TypeScript ESM strict; Zod at the boundary (HTTP/CLI); tests with node:test via tsx; express.js as HTTP framework
- Commands: dev (API on localhost:3000), cli, test, and typecheck — take them from package.json, one line each
- Structure: src/domain (types + Zod, no IO), src/store (in-memory persistence behind an interface), src/service (rules), src/http, src/cli.ts, specs/ (spec-driven)
- Conventions: layers do not skip (http/cli → service → store); external input validated with Zod; domain errors are classes translated at the edge; new logic ships with tests; typecheck and test always green; never commit secrets or read .env
- Workflow: /specify → /plan → /tasks → /implement, with human review between phases; artifacts under specs/
Maximum 40 lines. No style guide.


## Service instructions

Create  service-layer context rule (.cursor/rules/service.mdc, globs src/service/**): 

---
applyTo: "src/service/**"
---
Service rules: pure functions where possible; never import from src/http

Create the service context instructions and save the prompt.



## Agent rules

Create a set of agent rules for this project.

Allowlist:
npm run
npm test
node
/^git (status|diff|add|commit)\b/

DenyList:
rm -rf
sudo
/^git push\b.* --force/
cat .env


> Henceforth, save every prompt inputs at .chat-history/log.md ina  structured way with date/timestamp, author and  device


# SPEC-DRIVEN framework

## Constitution

Create a NEW file at specs/constitution.md with the content below. Do not change any existing files.

## Constitution - FDE Application/Platform

Non-negotiable principles that every spec, plan, task, and piece of code must follow.

1. Explicit layers. Dependencies flow http/cli → service → store. Domain does no IO.
2. Validation at the boundary. All external input is validated with Zod before becoming domain data.
3. Errors are domain errors. Predictable failures become error classes, translated to status/output at the edge.
4. Tests are part of the task. No logic lands without a test. Typecheck and test must be passing.
5. Security by default. No secrets in the repo. Destructive actions go through guardrails (deny list / pre-commit), not trust in the model.
6. Spec before code. Relevant changes go through spec → plan → task → implement, with human review between phases.
7. Small and reversible. Each task fits in one commit.

## Required stack

Node 22, TypeScript ESM strict, Zod, node:test via tsx, express


## Specify

Create the file .cursor/specify.prompt.md

---
mode: agent
description: Creates the specification (what and why) for a feature, without code.
---

Write a specification for the feature described below.

Rules:

- Read specs/constitution.md and respect all principles
- Do NOT write code or implementation decisions
- Create specs/<NNN>-<slug>/spec.md (next free number) with:
  1. Context/problem
  2. User stories ("As <role>, I want <goal>, so that <benefit>")
  3. Numbered functional requirements (RF-1…)
  4. Acceptance criteria in EARS ("When <event>, the system shall <response>")
  5. Out of scope
  6. Open questions
  (verify topic numbering and fix the language)
- If anything is ambiguous, ASK before finalizing

## Plan

Create plan.prompt.md

---
mode: agent
description: Generates the technical plan (HOW) from an existing spec.
---

Generate the technical plan for the indicated feature (the text after the command is the number or path).

- Read the feature's spec.md and specs/constitution.md
- Create plan.md in the same folder as the spec, containing:
  1. Architecture — layers/files created or changed (http/cli → service → store)
  2. Data model — types and Zod schemas
  3. Contracts — HTTP routes and/or CLI commands, with input/output
  4. Decisions and trade-offs
  5. Test strategy (node:test)

- Do not implement anything yet. Call out risks and points that need a human decision.

## Tasks

Create tasks.prompt.md

---
mode: agent
description: Breaks the plan into small, ordered, testable tasks.
---

Generate tasks.md for the indicated feature (the text after the command is the number or path).

- Read the feature's spec.md and plan.md
- Numbered list of each task:
  - small enough for a single commit
  - clear "done" criterion (e.g. test X passes)
  - declares dependencies when there are any
  - starts with "- [ ]" so we can track progress
- Order by dependency. Do not implement anything.

## implement

Create implement.prompt.md

---
mode: agent
description: Implements pending tasks one by one, with tests.
---

Implement the tasks from tasks.md for the indicated feature (text after the command).

One task at a time:

1. Pick the next "- [ ]" whose dependencies are already done.
2. Implement following plan.md, the instructions, and the constitution.
3. Use SOLID and Clean Archtecture principles as much as possible
4. Write/update tests and run npm run test and npm run typecheck.
5. Only mark "- [x]" when green.
6. Stop after a cohesive slice and ask for review.

Never disable tests/types to "make it pass". If the spec is wrong, stop and say so.