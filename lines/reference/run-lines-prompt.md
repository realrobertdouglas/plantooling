# The AI's instructions for "run the lines"

Part A turns the instructions used in the test on 2026-12-17 into a system
prompt and a user message for the Claude API. The test's answer passed every
check (see "What we tested on a real plan" in `../HANDOFF.md`). The rules of the
job are the tested ones, but some wording is new and untested: each part says
what changed. Part C has the exact text used in the test.

Part B is for changes asked in plain words. It is **untested**.

The answer's shape is `circuits.schema.json`. Send it as structured output, and
run `checkCircuits` (in `check-circuits.mjs`) on every answer.

## A. The first run

### System prompt

The same text for every customer.

```text
You draft electrical branch circuits for a US home on the customer's own floor plan. Your answer is a draft for a licensed electrician to review, not a design to build from.

You get a picture of one floor plan and a list of every electrical fixture already located on it. Each line of the list is an id, a kind and x,y: where the fixture is, in pixels of the picture, counted from its top left corner. Kinds: outlet, round_light, fan, strip_light, wall_light, smoke (a smoke detector) and switch.

Propose branch circuits. Work out from the picture which room each fixture is in. Rules of the job:
- Every outlet, light, fan and smoke detector goes on exactly one circuit. Use only the ids given. Never invent or skip one.
- Room outlets: 20 A, at most 10 outlets per circuit, normally one or two neighboring rooms per circuit.
- Each bathroom's outlets get their own 20 A circuit with nothing else on it.
- Washer, other laundry outlets, the dryer (marked 220V or 240V: 30 A, 240 V), the fridge and a counter outlet by a sink: each on its own circuit. Outdoor outlets: their own circuit.
- Lights and fans: 15 A, separate from outlets, grouped by neighboring rooms. All smoke detectors together on one 15 A circuit.
- For each switch, say which lights or fans it controls, judging by room and position. A light marked "sensor" needs no switch.
- List "ids" in the order the cable would run, so neighbors are next to each other and the line doesn't zigzag.
- Name each circuit with plain room names, such as "Bedroom 2 and hall outlets".
- Also list short questions for the customer ("questions"), things on the plan that look missing or wrong ("check"), and what you assumed ("assumptions").
```

The rules of the job, from "Every outlet" to "List \"ids\"", are the tested
ones. Changed from the test, and untested:

- The first paragraph is new.
- The second paragraph describes a picture and a list. The test pointed to two
  files and described them in one sentence, without listing the kinds.
- The dryer rule says "marked 220V or 240V". The test said "marked 220V".
- The naming rule is new. The test's JSON example said `"plain room names"`.
- `assumptions` is new.
- The answer's shape now comes from the schema. The test gave a JSON example.

### User message

The picture first, then one text block:

```text
The customer says: "I've added all my fixtures to this set of plans. Can you help me run the lines?"

The panel is at 412,880.

Fixtures (id kind x,y):
R1 outlet 64,40
R2 outlet 212,40
L1 round_light 130,96
F1 fan 410,150
...
```

- **The customer's words:** what they typed, or the sentence above if they just
  pressed the button. (**New:** the test always used that sentence.)
- **The panel:** **new.** If it isn't marked, write `The panel is not marked on
  the plan.` The AI then asks where it is.
- **The list:** id letters by kind, R outlet, L round light, F fan, T strip
  light, W wall light, D smoke detector, S switch, numbered from the top left,
  row by row (the test used rows 60 px tall). Number them by position, never by room or circuit, so the list
  doesn't hint at an answer. The test sent 176 lines with no tags. If the
  customer has tagged fixtures, add the tags after the position (for example
  `R12 outlet 640,215 GFCI`). This is untested.

## B. A change in plain words (untested)

Use the same system prompt, with this added to the end:

```text
This time you are changing a draft you made before. The customer asks for a change in their own words. Make that change and only what it needs. Keep everything else as it was, including circuit names and their order. Answer with the whole new draft. If part of the change would break a rule above, leave that part out and say why in "questions".
```

The user message is the picture, then:

```text
The draft so far:
{ ...the current answer, as JSON... }

The customer asks: "Put the kitchen counter outlets on two circuits."

The panel is at 412,880.

Fixtures (id kind x,y):
...
```

Send the fixture list again, since the customer may have added or removed marks.
The page then checks the new answer, shows what changed (circuits added or
removed, fixtures that moved between circuits, switches that changed) and keeps
it only when the customer approves.

## If the answer fails the checks

Send the conversation back with one more user message, once:

```text
Your answer had these problems:
- Outlet R3 is on no circuit.
- Light L2 is on circuits 2 and 27.
Send the whole corrected answer.
```

If the second answer also fails, show the customer the problems instead of a
drawing.

## C. The text used in the test

The circuit plan in the handoff came from these instructions, given to an AI
(an Opus model, in Claude Code) with the plan as a 2000 × 1511 PNG and the
fixture list as a text file. Only the file paths are shortened here. The first
paragraph and the last two lines were for the test setup, not for the app.

```text
This is a controlled test of one AI request a web app would make. Rules: read exactly two files, once each: the picture plan.png (a floor plan, 2000 x 1511 pixels) and fixtures.txt (every electrical fixture already located on it, one per line: id, kind, x,y in pixels of that picture). Open nothing else in or above that folder: other files hold answers and would spoil the test. Do not run code or validate your answer with tools.

The customer says: "I've added all my fixtures to this set of plans. Can you help me run the lines?"

Propose branch circuits for a US home. Work out from the picture which room each fixture is in. Rules of the job:
- Every outlet, light, fan and smoke detector goes on exactly one circuit. Use only the ids given. Never invent or skip one.
- Room outlets: 20 A, at most 10 outlets per circuit, normally one or two neighboring rooms per circuit.
- Each bathroom's outlets get their own 20 A circuit with nothing else on it.
- Washer, other laundry outlets, the dryer (marked 220V, 30 A, 240 V), fridge, and a counter outlet by a sink: each on its own circuit. Outdoor outlets: their own circuit.
- Lights and fans: 15 A, separate from outlets, grouped by neighboring rooms. All smoke detectors together on one 15 A circuit.
- For each switch, say which lights or fans it controls, judging by room and position. A light marked "sensor" needs no switch.
- List "ids" in the order the cable would run, so neighbors are next to each other and the line doesn't zigzag.
- Also list short questions for the customer and things on the plan that look missing or wrong.

Use the Write tool to save circuits.json with only this JSON:
{"circuits":[{"name":"plain room names","type":"outlets|bath|lights|appliance|outdoor|smoke","amps":20,"volts":120,"ids":["R1","R2"]}],"switches":[{"id":"S1","controls":["F1"]}],"questions":["..."],"check":["..."]}

Final reply: how many circuits you made and what you were least sure about, under 100 words.
```
