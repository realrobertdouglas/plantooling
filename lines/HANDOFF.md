# Handoff: "Run the lines"

Last updated 2026-12-17. Branch `one-room-trial`. Nothing here is on the live site.

**In one sentence:** a customer uploads a floor plan that already shows their fixtures, says *"I've added all my fixtures to this set of plans. Can you help me run the lines?"*, and gets back a drawn, checked draft of their circuits that they can change in plain words and print. Plumbing comes next, the same way.

Read this file first. Then read `trial/HANDOFF.md` for the parts of the trial page you can reuse and for cautions that still apply. `PROMPT.md` in this folder is a ready-made brief for whoever builds this.

**Contents**

1. [Why this, and not the trial](#1-why-this-and-not-the-trial)
2. [What the customer gets](#2-what-the-customer-gets)
3. [What we tested on a real plan](#3-what-we-tested-on-a-real-plan)
4. [How it should work](#4-how-it-should-work)
5. [The parts and where they run](#5-the-parts-and-where-they-run)
6. [The AI call](#6-the-ai-call)
7. [Checks, drawing and saving](#7-checks-drawing-and-saving)
8. [Build order, and what "done" means](#8-build-order-and-what-done-means)
9. [Reference code in this folder](#9-reference-code-in-this-folder)
10. [The private test kit](#10-the-private-test-kit)
11. [Plumbing, next](#11-plumbing-next)
12. [Open questions for the owner](#12-open-questions-for-the-owner)
13. [Rules that still apply](#13-rules-that-still-apply)

## 1. Why this, and not the trial

The trial in `trial/` has the customer outline one room, mark everything in it by hand, and then ask an AI for one change at a time. The owner tried it and said it isn't what they want.

What they want: upload a whole plan with the fixtures already drawn on it and say "run the lines." On 2026-12-17 Claude made two drafts that way, by hand, on a real plan the owner supplied: one for electrical and one for plumbing. The owner called them "phenomenal" and asked for the same thing in the app.

Those drafts took close work: zooming into parts of the plan, searching the picture for outlet symbols with code, and checking the result. An app gets one AI call at a time, not that. So we tested which parts the app can do itself and which parts a single AI call does reliably. The answer is in section 3, and it shapes everything after it.

## 2. What the customer gets

The hand-made electrical draft, which is the target, had:

- The plan, faded, with each circuit drawn on top as a colored line through its fixtures, in the order the cable runs, with a dot on each fixture. Colors by type: room outlets blue, bathroom outlets teal, lights and fans orange, laundry and appliances purple, smoke detectors red. The reference code adds outdoor outlets in green.
- An arrow on each circuit where the line leaves for the panel (the "home run"), ending in the circuit's number in a round tag.
- Switch legs: thin dashed lines from each switch to the lights and fans it runs.
- Tick boxes to show or hide each type, and a click on a circuit, on the plan or in the list, to see it alone.
- A list of circuits: number, rooms, how many things are on it, breaker (15 A, 20 A, 30 A double-pole) and typical wire (14/2, 12/2, 10/3, for the electrician to confirm).
- Sections for "Needed to finish the lines" (questions for the customer), "Please check on the plan" (things that look missing or wrong) and "What I assumed".
- On screen and on every printed page: *Draft to discuss with an electrician. Not for construction.*
- Printing to PDF on tabloid (11 × 17 in) paper.

It had 38 circuits for 103 outlets, 51 lights and fans and 7 smoke detectors. The plumbing draft did the same for drains, vents and water lines (section 11).

The drafts show a real home, so they are not in this repo. The owner can share them privately with the test kit (section 10).

## 3. What we tested on a real plan

Everything below was measured on 2026-12-17 on one real one-floor plan, as a 2000 × 1511 px picture. Its 176 fixtures were listed by hand, and the outlets confirmed by an image search: 103 outlets (27 marked GFCI and one marked 220V), 18 round ceiling lights, 10 fans, 18 strip lights, 5 wall lights, 7 smoke detectors and 15 switches.

**It's one plan.** Every number here needs checking on more plans, in other drawing styles.

### Finding the fixtures

| How | Outlets found, of 103 | Wrong marks |
|---|---|---|
| The AI alone, one look at the whole plan | 91 (within 8 px), 94 (15 px), 95 (25 px) | 6, 3, 2 |
| Click one outlet and search the picture for copies | 46–53, from 4 different clicks | 0 |
| The same, also looking for copies turned 90°, 180° and 270° | 101–103, from the same 4 clicks | 0 (19 for one click at a looser setting) |
| A click 2–5 px off the middle of the outlet | 73–103 | up to 200 |
| Off the middle, then moved to the middle of the nearby ink | 73–103, average 98.8 over 32 clicks | 3 across all 32 |
| Random clicks up to 5 px off, moved to the ink, then one more click on an outlet it missed | 21 of 24 tries ended at 102–103; the worst at 63 | 0 |

The AI alone missed 4 bathroom GFCI outlets, 2 in a dressing room and 2 in bedrooms. Those would have been left off every circuit. **So don't ask the AI to find fixtures by looking.** Let the app find them and the customer confirm them.

Other symbols, clicked in the middle, at the usual strictness (0.7):

| Symbol | Found | Wrong marks |
|---|---|---|
| Round ceiling lights | 16–17 of 18 | 0 |
| Fans | 10 of 10 | 0 |
| Smoke detectors | 7 of 7 | 0 |
| Strip lights | 15 of 18 | 23 |
| Switches, at a looser 0.6 | 15 of 15 | 1,585: unusable |

Every search missed one light that is half covered by a label box. A second click right on it brought the lights to 18 of 18, with nothing wrong. When that click was first moved to the middle of the nearby ink, the label pulled it 9 px off, and its mark landed beside the light. So keep a click on a missed fixture where the customer put it.

Strip lights come in different lengths. A switch is a thin "$" that looks like text and line ends. Have the customer mark switches by hand, or leave them out of version 1.

**Blurry plans:** we shrank the plan to 1400 and to 1000 px wide as a JPEG, then blew it back up. All 103 outlets were still found, but with 14–44 and 175–213 wrong marks (at a looser setting, 0.6). Ask for the sharpest file, and warn when a page is small or blurry.

**Speed:** one search over the 2000 × 1511 page takes about 0.5 s for outlets, 0.8 s for smoke detectors, 1.1 s for round lights and 2 s for fans, in Node on an Apple Silicon Mac. Chrome runs the same JavaScript engine. Safari, Firefox and phones are untested.

### Planning the circuits

We gave a fresh AI (Claude, set to an Opus model, run through Claude Code) the plan picture at full size and the numbered list of all 176 fixtures: id, kind and position, nothing more. No rooms, no GFCI or 220V marks, nothing grouped. It had one look, with no zooming and no code. The exact instructions are in part C of `reference/run-lines-prompt.md`.

In about 1¾ minutes it returned:

- 34 circuits: 11 for room outlets, 9 for bathrooms (one each), 5 for appliances (a counter outlet by a sink, the fridge, the washer, the dryer and the other laundry outlets), 1 for outdoor outlets, 7 for lights and fans, and 1 for smoke detectors.
- Which lights and fans each of the 15 switches runs.
- 6 questions for the customer and 10 things to check.

`reference/check-circuits.mjs` found no problems: every fixture on exactly one circuit, no made-up ids, and no more than 10 outlets on a circuit. Compared with the hand-checked room list, every bathroom's outlets were alone on that bathroom's circuit.

It read the picture well. It found the one 220V dryer outlet by itself (the list didn't say which outlet it was) and gave it its own 30 A, 240 V circuit. Its flags were the kind an electrician raises: a fan with no switch, a kitchen counter that needs two 20 A small-appliance circuits, no range or dishwasher shown, no carbon monoxide detectors, rooms with no smoke detector, and AFCI protection for bedrooms.

Weak spots: two runs jump about 500 px across the plan, joining outdoor fixtures on opposite sides. It assumed a separate toilet room belonged to the bathroom next to it, and asked about it. The order of each run is a sensible guess, not a cable route. **No electrician has reviewed this answer.**

`reference/draw-circuits.mjs` drew that answer automatically with nothing adjusted by hand: 34 numbered circuits and 23 switch legs, in the style of the hand-made draft. With no panel marked, the arrows point away from each circuit instead of toward the panel. The drawing is in the private test kit.

### What this means

- **The app finds the fixtures.** The customer clicks one of each kind, checks the marks, and clicks any it missed.
- **The AI does the judgment:** which room each fixture is in, how to group them, the order of each run, which switch runs what, and what to ask.
- **The app checks the AI's answer and draws it.** The answer names fixtures by id and never gives positions, so every line lands on a real fixture.

## 4. How it should work

What the customer does:

1. **Open the plan:** a PDF or a picture. Pick the page, and crop to the floor plan if the sheet holds more. Reuse the trial's PDF opening.
2. **Mark the panel:** one click. If they don't know where it is, they skip this and the AI asks.
3. **Find the fixtures, one kind at a time.** "Click one outlet." The app moves the click to the middle of the symbol, searches the page, and shows every find as a mark with a count: "Found 98 outlets." Then: "Click any it missed" (each click puts a mark exactly where it lands, searches again, and merges the finds) and "Click a wrong mark to remove it." A strictness slider helps on odd plans. Then the same for round lights, fans, strip lights, wall lights and smoke detectors. Switches are marked by hand, or skipped in version 1.
4. **Run the lines:** one button. The first time, a consent screen (section 6). Then a progress note, since it takes one to three minutes.
5. **Read the draft:** the drawing, the circuit list, the questions and the warnings from the checks.
6. **Change it in plain words,** such as "Put the kitchen counter on two circuits" or "The panel is in the garage." The AI returns a whole new answer. The app checks it, shows what changed, and the customer approves or discards it. Undo is always there.
7. **Save and print.** Work saves in the browser as they go. The PDF has the draft warning on every page.

Leave out of version 1: finding switches automatically, more than one page at a time, routes that follow walls (the lines show grouping and order, not the cable path), load calculations and panel sizing (an electrician's job), and plumbing (section 11).

## 5. The parts and where they run

The site is static files on GitHub Pages, built from `main`. It has no server of its own, and a static page can't keep a secret, so the AI key can't live in the page.

| Part | Where | Notes |
|---|---|---|
| The page | `lines/index.html`, `lines/app.mjs`, `lines/lines.css`, all new | A separate page, like `trial/`, marked `noindex` until launch. |
| Opening plans | in the page | `reader/v1/` (pdf.js), as `trial/app.mjs` does in `open`, `openPage` and `toPicture`. |
| Finding fixtures | a Web Worker | `reference/find-symbols.mjs`. A search takes seconds, so never run it on the page's main thread. |
| Checks | in the page | `reference/check-circuits.mjs` |
| Drawing | in the page | `reference/draw-circuits.mjs` |
| Saving | in the page | IndexedDB, like `trial/saves.mjs`. |
| The AI call | a small server function, new | Holds the Anthropic API key. Use a Supabase Edge Function (the site already calls one, `plantooling-review`) or a Cloudflare Worker. Put its source in `lines/server/`, and never the key. |

The page's Content-Security-Policy must allow the server. Start from the trial's policy and add `connect-src 'self' https://YOUR-FUNCTION-HOST`.

### The server function

One endpoint, `POST /run-lines`, for the first run and for changes.

- **Request:** `{ image, width, height, fixtures, panel, words, current }`, where `image` is the page as base64 PNG, `fixtures` is `[{id, kind, x, y, tags?}]`, `panel` is `{x, y}` or `null`, `words` is what the customer typed, and `current` is the answer being changed (or `null` on a first run).
- **Response:** `{ answer, usage: {input_tokens, output_tokens}, ms }`, or `{ error }` in plain words.

It must:

- Accept calls only from plantooling.com, plus localhost while building. This stops other websites from using it, but not scripts, so the limits below still matter.
- Refuse large requests: say, a body over 8 MB or more than 2,000 fixtures.
- Limit runs per visitor and per day, and stop for the day at a spending cap. Also set a monthly spend limit in the Anthropic Console. Without these, anyone who finds the address can run up the owner's bill.
- Keep nothing. Don't store or log plans, fixtures or answers. Log only the time, token counts and errors.
- Read the key from the platform's secret settings. The owner puts it there, and the builder never needs to see it.

## 6. The AI call

Checked against Anthropic's documentation on 2026-12-17. Check again when you build.

- **Model:** Claude Opus 5.5, `claude-opus-5-5`. At this writing it costs $4 per million input tokens and $20 per million output tokens. The test ran on an Opus model through Claude Code, not through the API, so re-measure accuracy once the server works.
- **The picture first, then the text,** in one user message. Send the rendered page as a PNG, never the PDF: the AI must see the same pixels the fixture positions refer to.
- **Size:** to be read without being shrunk, the picture's long side must be at most 2576 px, and `ceil(width / 28) × ceil(height / 28)` at most 4784. The test's 2000 × 1511 comes to 3,888. A 3:2 sheet fits at about 2352 × 1568. If the working picture is bigger, scale it and every fixture's x and y by the same factor before sending. The answer names fixtures by id, so nothing needs scaling back. To get an error instead of a silent shrink, set `"transformations": {"oversized_image": "error"}` on the image block.
- **Structured output:** set `output_config.format` to `{type: "json_schema", schema: …}` with `reference/circuits.schema.json`. The API then returns JSON in that shape. Keep the schema to what the API supports: every object needs `additionalProperties: false`, and limits such as `minimum` and `maxLength` are not allowed.
- **Thinking and effort:** this model always thinks and can't be told not to. Set `output_config.effort` yourself, since it defaults to `medium`. Start at `high`, then measure whether `medium` is as good.
- **Streaming:** stream the response, and give `max_tokens` plenty of room, since thinking counts toward it.
- **Check `stop_reason`** before using the answer. `max_tokens` means it was cut off, so retry with more room. `refusal` means it declined, so tell the customer plainly. Anthropic recommends turning on server-side refusal fallbacks for this model (`fallbacks: "default"` with the beta header `server-side-fallback-2026-07-01`). Check that it works alongside structured output.
- **Don't send** `temperature`, `top_p`, `thinking: {type: "disabled"}`, `budget_tokens` or a forced `tool_choice`. This model rejects them.
- **Always run the checks** on the answer. If there are problems, send them back once and ask for the whole corrected answer (`reference/run-lines-prompt.md` has the wording), then check again. If it still fails, show the problems instead of a drawing.
- **Cost, estimated:** about 6,000 input tokens (the picture about 3,900, the fixture list about 1,400, the instructions about 600) comes to about $0.02–$0.03. The answer is about 2,000 output tokens, plus thinking that we guess at 5,000–20,000 tokens, so expect roughly $0.10–$0.50 a run. A change costs about the same, since the plan is sent again. Measure `usage` on the first real runs before setting prices or caps.
- **Time:** the test took about 1¾ minutes. Show progress, and let the customer keep the page open while it works.

**Consent**, shown before the first run: what is sent (this page of the plan and the marks), who gets it (Plan Tooling's server, and Anthropic, the company that makes the AI), and what is kept (nothing on our server; for Anthropic, check their current terms for API data and say how long they keep it). Then a "Send and run the lines" button. The owner approves the wording.

## 7. Checks, drawing and saving

### Checks

`reference/check-circuits.mjs` returns `problems` (the answer can't be shown) and `warnings` (show them beside the drawing).

- **Problems:** the answer isn't in the expected form, an unknown circuit type, a voltage other than 120 or 240, a circuit with nothing on it, a made-up id, a fixture on no circuit or on two, a switch on a circuit's list, a fixture of the wrong kind for its circuit (such as a fan on an outlet circuit), or too many outlets on one circuit.
- **Warnings:** unusual breaker sizes, a 240 V circuit feeding more than one thing, smoke detectors split across circuits, switches that control nothing, lights and fans with no switch (one line for all of them), and long runs once the plan's scale is known.

Not checked yet, and worth adding:

- That a bathroom circuit holds only that bathroom's outlets. This needs the AI to name each fixture's room, a small change to the schema.
- Kitchen small-appliance circuits, and AFCI and GFCI protection.

None of this makes a plan "to code". Say "checks passed", never "compliant".

### The drawing

`reference/draw-circuits.mjs` returns an `<svg>` as text. This page CSS adds focusing and layers:

```css
svg.lines [data-n] { cursor: pointer }
svg.lines.focus .c, svg.lines.focus .tag { opacity: .12 }
svg.lines.focus .on { opacity: 1 }
svg.lines .off { display: none }
```

A click on anything with `data-n`, on the plan or in the list, adds `focus` to the svg and `on` to everything with that number. A second click clears it. A type's tick box toggles `off` on `.c.TYPE` and `.tag.TYPE`. The hand-made draft printed with `@page { size: 17in 11in; margin: 9mm }` and `print-color-adjust: exact`.

Known limits:

- Lines are curves between fixtures, not routes along walls.
- Tags keep clear of each other, but not of text on the plan.
- With no panel marked, the arrows point away from each circuit.

### Saving

Follow `trial/saves.mjs`, and the way `trial/app.mjs` calls it: IndexedDB, pictures in their own store, a revision number that catches the same plan changed in another tab, and no save until something really changes. Keep:

- the page picture, its size and scale;
- the marks, and how each was made (search or by hand);
- the panel;
- every answer with its checks;
- every change request, and which answer is current.

## 8. Build order, and what "done" means

Work on a new branch made from `one-room-trial`. After each step, stop, show the owner, and get an OK.

1. **Marks, with no AI.** The new page; opening a plan; marking the panel; click-one-find-all in a Web Worker with progress; click-one-it-missed and click-to-remove; the strictness slider; working out the symbol's size from the click (the finder needs a radius; test this); hand marks for switches; saving.
   *Done when,* on the private test plan and two more plans, outlets come within 2 of the true count after at most three extra clicks; each search takes under 10 seconds on an ordinary laptop in Chrome, Safari and Firefox; and it's usable on a phone 375 px wide.
2. **Draw and check a stored answer, with no AI.** Load the test kit's answer, or the made-up one in `reference/tests.mjs`. Add the checks, the drawing, layers, focusing, the circuit list, the questions and printing.
   *Done when* the owner says it looks like the hand-made draft, and it prints cleanly to PDF in all three browsers.
3. **The server and the live AI.** The server function with the protections in section 5, the consent screen, progress, the checks and one automatic retry.
   *Done when* it runs end to end on three or more plans, passing the checks on the first or second try, and the time and tokens of every run are recorded.
4. **Changes in plain words,** with approve, discard and undo.
   *Done when* ten everyday requests work on the test plan, such as: two circuits for the kitchen counter, move the hall lights to the bedroom circuit, the panel is in the garage.
5. **Launch.** An electrician reviews a few drafts. The owner approves the wording, the privacy text and the limits. Link the page from the home page, and merge to `main` with the owner's OK.

Then plumbing (section 11).

## 9. Reference code in this folder

`node lines/reference/tests.mjs` runs 16 tests on made-up plans. All pass.

| File | What it is |
|---|---|
| `reference/find-symbols.mjs` | Click-one-find-all, plus `centerOnInk`, `mergeMatches`, and `toGray` for canvas pixels. No dependencies, so it runs in a worker. |
| `reference/check-circuits.mjs` | The checks on an AI answer. |
| `reference/draw-circuits.mjs` | The answer drawn as SVG over the plan. |
| `reference/circuits.schema.json` | The shape of the AI's answer, for structured output: the test's shape plus `assumptions`. |
| `reference/run-lines-prompt.md` | The AI's instructions: the text used in the test, a version for the API, and untested wording for changes and retries. |
| `reference/tests.mjs` | Tests for all of the above. |

Settings that worked on the test plan, at 2000 px wide: `radius: 7` for outlets, 9 for round lights and smoke detectors, and 12 for fans, with `minScore: 0.7` throughout and `apart` (how close two finds may be) at 12, 14, 20 and 20 px. The radius depends on the symbol's size on the page, so the app must work it out for each plan. One way: grow a square from the click until its edge is mostly paper, and let the customer adjust it.

On the test plan, `find-symbols.mjs` found exactly as many fixtures, with the same wrong marks, as the code used in the tests, and ran about 4 to 12 times faster.

## 10. The private test kit

The test plan shows a real home, so it is not in this repo and must never be. The owner has it in a separate folder, `lines-private-test-kit`, to share privately with whoever builds this. It holds:

- the plan picture (PNG), plus a raw gray copy for Node;
- the checked answer key: every fixture's kind and position, and each outlet's room and marks (GFCI, 220V);
- the AI's answers from the tests (the outlets it found by looking, and the circuits);
- scripts that score the finder and the circuits against the answer key;
- the two hand-made drafts (HTML and PDF) and the automatic drawing of the AI's answer;
- a README with the results to expect.

Keep it outside the repo folder. For tests you can commit, use plans you're allowed to share: draw some, or ask customers for permission.

## 11. Plumbing, next

The hand-made plumbing draft had 37 fixtures (toilets, bathroom sinks, showers, tubs, a washer, a laundry sink and a bar sink) in 8 groups, each draining to a stack. It drew drain lines to each stack, vent points, and hot and cold water lines from a supply point. It added up drain and water-supply fixture units from a table of typical home values, and the script that drew it checked that every fixture connected to its stack and to the water lines it needs. Its questions included where the water main, water heater and sewer exit are, and what is on the floors above and below. No plumber has reviewed it.

To offer it, use the same flow:

1. Find the fixtures. Toilets, sinks, showers and tubs are distinct symbols, so the finder should work, but test it.
2. The customer marks the water heater, the water main and the sewer exit, if they know them.
3. The AI groups fixtures by stack and orders each run.
4. The app checks the answer and draws it.

The fixture-unit tables and pipe sizes must come from the plumbing code in force (the IPC or UPC, plus local changes), with a plumber's review. The hand-made draft used typical numbers that no one has checked. Nothing in plumbing has been tried in the app flow yet.

## 12. Open questions for the owner

1. **The server.** Who manages the Supabase project behind `plantooling-review`, and can the builder add a function there? Its source isn't in this repo. If not, a Cloudflare Worker is fine.
2. **Paying for the AI.** Free with limits, a sign-in, or paid per plan? This sets the limits in section 5.
3. **Privacy.** Is it OK to send plans to Anthropic for this? Approve the consent wording.
4. **Where first.** Which states, homes or commercial, and which code edition? The tests assumed a US home and common US practice, with no code edition named.
5. **Review.** Will a licensed electrician review a few drafts before launch?
6. **Test plans.** Who can supply five or more plans, in different drawing styles, that the builder may use?

Step 3 of the build needs answers to the first three.

## 13. Rules that still apply

- **A push to `main` deploys plantooling.com.** Work on a branch, and the owner OKs every merge.
- **The repo is public.** Never commit a real plan, its fixture list or a drawing of it.
- **No keys in the page or the repo.**
- **Nothing leaves the customer's browser** until they agree on screen.
- **The AI proposes; the customer approves.** Every change is shown before it's kept, and can be undone.
- **Never promise "to code."** Every screen and printout says it's a draft for a licensed professional to review.
