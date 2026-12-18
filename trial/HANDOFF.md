# Handoff: one-room electrical trial

Last updated 2026-12-17. Branch `one-room-trial`. Nothing here is on the live site.

> **Read [`lines/HANDOFF.md`](../lines/HANDOFF.md) first.** After trying this trial, the owner chose a different direction: upload a whole plan with the fixtures already on it, and get a drafted, checked set of circuits back. That handoff explains the plan, and it replaces the "Suggested next steps" below. This file stays for the parts of the trial that get reused there, such as opening PDFs and saving in the browser.

## The goal

Someone uploads a set of plans and says what they want changed. Their own AI turns that into changes, one at a time. The site checks each change against plumbing, electrical and HVAC rules. The person approves it, and the result goes to an architect or tradesperson who can do the work.

The rules that make this safe:

- The AI only **proposes**. Only the person on the site can approve.
- **One change at a time.** Each change is tied to a session key and a plan version number. An answer with two changes, a wrong key or an old version number is refused.
- **The site does the checking, not the AI.** Each rule returns passed, not allowed, or "a pro must confirm", and names the code section.
- **Never promise "to code."** The site says which checks passed. Local rules, permits and a licensed professional still decide.

## Where things stand

The live site (`index.html` at the repo root) does not do this yet. It marks up a picture, approves changes as a batch, checks no building codes, and can only use the AI built into some browsers. Its "Connect an agent" code is unfinished and hidden. See "Findings about the live site" below.

This branch adds a separate trial page in `trial/` that does the full loop for **one room, outlets and ceiling lights only**:

1. Upload a PDF or image, or open a sample room.
2. Set the scale by clicking a printed length. Outline the room. Mark doors, outlets, lights, sinks, tubs and showers.
3. Type a request and copy the generated prompt into any AI (ChatGPT, Claude, Gemini and so on). Paste its answer back.
4. The page checks the one change and draws it in blue. Approve, discard or undo.
5. Print the hand-off: before and after drawings, approved changes, what passed, and what a professional must confirm.

Plans save themselves in the customer's browser from the moment the room is outlined. The start page lists them, with Continue and Delete.

The site's own files are unchanged. The trial only reuses `reader/v1/` (the PDF reader) and, in tests, `room-engine.js`.

## Run it

You need Node 20 or later and Python 3.

```bash
git fetch origin && git switch one-room-trial
```

```bash
node trial/tests.mjs
```

All 21 tests should pass. One of them runs 2,000 random rooms through both our outlet-spacing rule and the one inside `room-engine.js`, and checks that they agree.

```bash
python3 -m http.server 4173 --bind 127.0.0.1
```

Run that from the repo root, then open http://127.0.0.1:4173/trial/. It must be served from the repo root, because the page loads `../reader/v1/`.

## Files

| File | What it does |
|---|---|
| `trial/plan.mjs` | The core: plan record, change format, every check, approve and undo, and the prompt text. It has no page code, so it can be tested on its own. **Change rules here.** |
| `trial/app.mjs` | The page: opening plans, clicking to mark the room, the change panel and the hand-off. |
| `trial/saves.mjs` | Saved plans, in the browser's own storage (IndexedDB). Raise `SAVE_FORMAT` if a change to the plan record means older saved plans can't be opened. |
| `trial/tests.mjs` | Tests for `plan.mjs`. |
| `trial/index.html`, `trial/trial.css` | Page shell and styles. Marked `noindex`. |

## Code rules in the trial

They are homes only, 2023 National Electrical Code, with no state or city changes:

- **406.9(C):** no outlet within 3 ft of a tub or shower.
- **210.8(A):** GFCI protection in bathrooms, kitchens and laundries, and within 6 ft of a sink, tub or shower.
- **210.52(A):** no point along a wall more than 6 ft from an outlet; doors break the wall.
- **210.52(D), (F) and (H):** bathroom outlet within 3 ft of the sink; laundry and hallway outlets.
- **210.70(A):** a light in kitchens, bathrooms, laundries and hallways.
- **410.10(D):** no hanging lights or fans within 3 ft of a tub or shower.

Other items show as "a pro must confirm": tamper-resistant outlets (406.12), AFCI protection (210.12), circuits, switches, fan supports and wires left behind.

A problem the room already had is shown but does not block a change, unless the change makes it worse. Requests about bearing walls, gas or panels are not sent to the AI at all. They go on the hand-off for the right professional.

**These rules were taken from trade articles, not the official code book, and no electrician has reviewed them.** Do that before any customer uses this.

## What was tested, and what was not

Tested:

- The 21 automated tests.
- Opening the site's 7-page sample PDF. A room was marked by hand and came out within an inch of the printed size.
- The full loop in a browser: approve, undo, a refused answer, a correction, a question back to the customer, and a structural stop.
- Printing the hand-off to PDF.
- Saving, in the desktop app's built-in browser: reload, closing the tab, a PDF plan, undo after reopening, the same plan open in two tabs, blocked storage, and delete.
- Prompts answered by fresh copies of Claude that had no other instructions. Once the prompt supplied technical defaults (GFCI, outlet height, light type), each returned one exact change. Two passed, and one was correctly blocked for breaking the spacing rule.

Not tested:

- ChatGPT, Gemini or other AIs.
- Your own real plans.
- Phones, beyond a quick look at the layout.
- Saving in Safari and Firefox.

## Limits

- Everything is marked by hand. The page does not find outlets or doors by itself, and it can't check what isn't marked.
- Plans are saved in one browser on one device. They don't follow the customer to another device, and clearing the browser's data erases them. Safari can also erase them after about a week without a visit. There is no backup file yet.
- Anyone who uses the same browser can open the saved plans.
- A suggestion waiting for approval is not saved as approved or checked. After reopening, the pasted answer is still there and has to be checked again.
- After reopening a multi-page PDF, only the page in use is kept.
- Plans are never uploaded. The prompt the customer pastes does give their AI the room's measurements.
- Kitchen countertop outlets, switches, ceiling heights and circuits are not handled.

## Open questions for the owner

1. **Which state and city come first, and is it homes or commercial?** That decides which code edition and local changes apply. The trial assumes homes with NEC 2023 and no local changes.
2. **Is there source code for two missing pieces?** Neither the `plantooling-review` service (on a shared Supabase project) nor the readable source behind `room-engine.js` is in this repo.

## Suggested next steps

1. Have a licensed electrician review the rules in `trial/plan.mjs`.
2. Try the trial with a real plan and the customer's usual AI.
3. Make the trial the site's main path, and retire the duplicate flows in `index.html`.
4. Add plumbing next, then HVAC. HVAC needs load figures that a 2D plan doesn't show.
5. Later, add an MCP connection that uses the same change format. GitHub Pages can't host it, so it needs a server.

## Cautions

- **A push to `main` deploys plantooling.com.** GitHub Pages builds from `main`. Work on a branch, and get the owner's OK before merging.
- **The repo is public.** Don't commit real customer plans.
- Pin a version if you pull in the upstream engine, MutinyBIM (permitzip/mutinybim). It releases several times a day.

## Findings about the live site

These are in `index.html` at the repo root, as of commit `cb376e4`:

- The main flow (`tradeFlow`, around line 4646) puts symbol stickers on a picture and approves everything with one button. Its checks (`checks()`, around line 5247) only write lines like "Confirm location and outlet type."
- An older editor (`#drawingStudio`, around lines 1903–2256) already has propose, preview, approve, discard and undo, but for one generated rectangular room only.
- The code for connecting an outside AI is unfinished. `requestChat` and `endChat` are called but never defined, `pairing` is never set, and the "Connect an agent" section is hidden.
- `room-engine.js` contains electrical tables, outlet spacing, some plumbing rules and tools for scaling a PDF that the site never calls. Its state code listings only cover Virginia, Maryland and DC.
- Searching `index.html` for NEC, IPC, GFCI, permit and similar terms finds nothing.
