# Brief for whoever builds "Run the lines"

Give everything below the line to the person or AI coding agent (such as Claude Code) who will build this. Share the private test kit with them separately: it's not in the repo.

---

You're building "Run the lines" for Plan Tooling (plantooling.com). The site is static files on GitHub Pages, built from the `main` branch of the public repo https://github.com/realrobertdouglas/plantooling.

The feature: a customer uploads a floor plan that already shows their fixtures and says, "I've added all my fixtures to this set of plans. Can you help me run the lines?" They get back a drawn, checked draft of their electrical circuits that they can change in plain words and print. Plumbing comes after, the same way.

Get started:

1. Clone the repo, switch to the `one-room-trial` branch, and make your own branch from it.
2. Read `lines/HANDOFF.md` in full, then `trial/HANDOFF.md`.
3. Run `node lines/reference/tests.mjs` and `node trial/tests.mjs`. All tests should pass.
4. Put the private test kit the owner gives you in a folder outside the repo.

Build in the order of section 8 of `lines/HANDOFF.md`, one step at a time. Start from the code in `lines/reference/`. Its numbers come from tests on one real plan, so check them on more plans. After each step, stop and show the owner what works. Tell them what you tested (which plans, which browsers) and what you didn't. Wait for their OK before the next step. Ask the owner the questions in section 12 early, because step 3 needs answers to the first three.

Rules:

- `main` is the live site. Never push to it or merge into it without the owner's OK.
- The repo is public. Never commit a real plan, its fixture list or a drawing of it.
- No API keys in the page or the repo. The key goes in the server's secret settings, and the owner puts it there.
- Nothing leaves the customer's browser until they agree on screen to send it.
- Run `checkCircuits` on every AI answer before showing it. The AI proposes, and the customer approves every change.
- Every drawing and printout says it's a draft for a licensed electrician to review. Never say "code compliant".
- Keep all tests passing, and add tests for what you build.
- Keep `lines/HANDOFF.md` up to date as you go: what's done, what was tested and what's left.
