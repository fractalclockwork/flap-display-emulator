# Flap display emulator

Local Solari-style split-flap board. There is no control page — send text over HTTP and the open board animates. MIT licensed for use in any project.

```bash
git clone https://github.com/fractalclockwork/flap-display-emulator.git
cd flap-display-emulator
npm start
```

## Start the board

```bash
npm start
```

Serves `http://127.0.0.1:8787` (localhost only). Open `/` in a browser. To put it fullscreen on the LG TV:

```bash
./scripts/display.sh
```

| Env | Default | Meaning |
| --- | --- | --- |
| `FLAP_ROWS` | `16` | Board rows |
| `FLAP_COLS` | `40` | Columns per row |
| `PORT` | `8787` | HTTP port |

## Read the current board

```bash
curl -s http://127.0.0.1:8787/api/board
```

Returns `{ rows, columns, alphabet, lines, colors }`. Each `POST` replaces the whole board, so for a partial update read this first, change the rows you care about, and post the full `lines` array back.

## Send text / update the display

```http
POST /api/lines
Content-Type: application/json
```

| Field | Required | Meaning |
| --- | --- | --- |
| `lines` | yes | Array of strings, at most `rows` entries |
| `colors` | no | Parallel array of `white`, `green`, `yellow`, or `red`. Omitted → all white |
| `rotate` | no | If `true`, spins the top-left and top-right cells once (not stored) |

Success is `200` with the normalized board. Bad input is `400` (or `413` if the body is too large) with `{ "error": "…" }`. An open board page picks up each successful POST and flips the changed cells.

### Text rules

- Uppercased; characters outside the flap alphabet become spaces
- Each line is padded or truncated to `columns`
- Missing lines become blank rows; more than `rows` lines is rejected
- Glyphs: `A–Z`, `0–9`, and `.-:/'`. Blank flaps sit throughout the sequence so clearing a cell is a short trip

## Curl examples

Replace the whole board:

```bash
curl -s -X POST http://127.0.0.1:8787/api/lines \
  -H 'Content-Type: application/json' \
  -d '{
    "lines": [
      "08:42  PLATFORM 3 TO BATH SPA ON TIME",
      "08:42  PLATFORM 8 TO LONDON   ON TIME"
    ],
    "colors": ["green", "green"]
  }'
```

Clear the board (blank every row):

```bash
curl -s -X POST http://127.0.0.1:8787/api/lines \
  -H 'Content-Type: application/json' \
  -d '{"lines":[]}'
```

Update only the top two lines (read, edit, write back):

```bash
node -e '
const url = "http://127.0.0.1:8787";
(async () => {
  const board = await fetch(url + "/api/board").then((r) => r.json());
  const lines = board.lines.slice();
  const colors = board.colors.slice();
  lines[0] = "19:40  PLATFORM 9 TO EXETER  DELAYED";
  lines[1] = "18:22  PLATFORM 2 TO BRISTOL CALLING";
  colors[0] = "red";
  colors[1] = "yellow";
  const res = await fetch(url + "/api/lines", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lines, colors }),
  });
  console.log(await res.json());
})();
'
```

One colored status line among whites:

```bash
curl -s -X POST http://127.0.0.1:8787/api/lines \
  -H 'Content-Type: application/json' \
  -d '{
    "lines": ["09:01  PLATFORM 5 TO SWANSEA  CALLING"],
    "colors": ["yellow"]
  }'
```

## Ready-made scripts

Point `FLAP_URL` at another host if needed (default `http://127.0.0.1:8787`).

| Script | What it posts |
| --- | --- |
| `node scripts/fox.js` | Pangram fill with 0–3 leading spaces |
| `node scripts/line.js` | Top two departure lines |
| `node scripts/board.js` | Full morning or evening board |
| `node scripts/schedule.js` | Live departures from the clock |
| `node scripts/flip-one.js` | Full alphabet spin on the corner cells |

## What happens on the display

Unchanged cells stay put. Changed cells flip forward through the alphabet until they reach the new character. About one line of motors is active at a time; the next line starts when a motor lands and frees current. Blank flaps in the sequence keep clears short.
