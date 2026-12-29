# syok-remake

Paste a post link, get an editable remake. Part of [Syok AI](https://syok-ai.com).

Syok Remake takes a short social video link, splits it into scenes, builds new first and last frames for each scene
with your own AI keys, generates new clips, checks every scene against the original, and puts the original audio back.
Nothing is spent unless you press Generate, and everything runs on your own accounts and credits.

This repository holds the code and the tests. The tests run here (free for public repositories).
The app page is served from syok-ai.com/syok-remake.

Status: work in progress.

## Face reference sheet (GNM)

**What it is.** Keeping one character's face the same from scene to scene is the hard part of a remake. This panel (open it on
the Remake page, under "Reference") draws a **3D head** from five angles (front, left and right three-quarter, left and right
profile) and a row of expressions (happy, surprise, wink and smile wide by default; you can pick up to six of the 20 the model
knows). You choose gender, ethnicity, a random seed (the same seed always gives the same face) and the expressions.

**What you get.** One sheet as a PNG, and every picture as its own PNG. "Use as character reference" puts the **front view** in
the Reference box (the other views and the sheet go along with it). It only supplies a picture: it does not start a swap or
any generation, and nothing is charged. "Left" and "right" always mean the subject's own left and right.

**The download.** The 3D data is about **32 MB** (the biggest file is 13.5 MB). It is **not** loaded when the page opens, nor
when you open the panel; it is fetched, from this site only, the first time you press "Make the sheet". After that it runs in
your browser (plain Canvas 2D, a small software renderer; no WebGL, no extra libraries, nothing sent anywhere).

**What it does not do.** This is a **3D reference render, not the swapped face and not a photo**. There is no hair, no skin
texture and no skin colour: the skin is the same neutral grey for every choice (ethnicity changes the face *shape*, not the
colour). The eyes look straight ahead. It will not make a clip look like the person; it gives you a consistent picture to feed
the character step and to compare against.

**How accurate is the 3D model?** The data is Google's own GNM Head weights, rounded to be small. Against Google's original
weights the rounding costs **at most 0.17 mm** (0.0001, 0.067, 0.087 and 0.170 mm in the four test cases, the last one an extreme
face; measured on 1,371 sample points of the head, not every point). The JavaScript port matches Google's own Python code
(on the same rounded weights) to **0.0001 mm**. Both are checked by tests (`test/gnm.test.mjs`, 11 tests against numbers made by
Google's code).

**Licence.** GNM Head is by Google, Apache License 2.0, Copyright 2026 Google LLC. What is here is a derived JavaScript port with
rounded data. See `NOTICE.md` and `gnm/LICENSE-GNM`. This tool keeps its **own copy** of GNM (`gnm/`) and loads it by relative
address; it does not fetch GNM from any other site or Syok tool.

**Where things are.** `gnm/` the model and data; `src/facecam.js` camera maths; `src/facerast.js` the rasteriser;
`src/facesheet.js` sheet logic, layout and file names; `src/face-ui.js` the panel; `tools/` the one-off conversion tools (not run
by anything).

## My shot list (no link needed)

Menu, *My shot list* (or *Use my own shot list* under the link box). Rules and calls: `src/shotlist.js`. Screen: `src/shotlist-ui.js`.

1. **Your shots.** Paste one shot per line (`SH07: The camera moves in (5s)`), a table copied from Excel, Google Sheets or a
   Markdown document, or open a `.csv`, `.tsv`, `.txt` or `.md` file. Up to 60 shots. Only a description column is required.
2. **Your pictures.** Choose them all at once. They are placed by file name: `SH07_FF` is the first picture of shot 7, `SH07_LF`
   its last picture (optional). The newest version (`_v02`) wins. Files that could belong to two scenes are never guessed.
3. **Make the clips.** The price is shown first and nothing starts before the tick and the button. Clips are made one at a time and
   the run stops at the first problem. The list is saved before each paid call and again with the job code, so a clip that was on
   its way when the page closed is picked up later without a second charge.

The engine is LTX-2 on the user's own Modal GPU (3 or 5 s clips, about $0.29 each, measured on 5 s clips at 720p). To change it, edit the
`ENGINES` table in `src/shotlist.js`. Lists, pictures and clips are kept in the user's Syok storage, in the folders *Syok Remake shot
lists*, *Syok Remake shot pictures* and *Syok Remake clips*. Clips are made one by one; this screen does not join them into one film.
Signed out, the screen works as a planner and sends nothing.

## My avatar

A talking video (never a live one) of the person themselves. They record a short video here and now (there is no upload or link
for it), after two head moves that a face check in the browser must see; then they type new words (free AI voice) or record them.
The video is made on their own Modal app, only after two ticks and one press. Screen `src/avatarui.js`, logic `src/avatar.js`, camera
check `src/avatarcheck.js`. It appears on the workspace layout only, and only when those three files are loaded (before
`remake-ui.js`, together with `filmvoice.js` and `orders.js`).

The face check is Google's MediaPipe Face Landmarker (Apache 2.0), fetched from jsDelivr and Google's model storage when Record now
is pressed. No picture leaves the page. The library's own usage report to Google is blocked in the page. The check reads face
points, so it cannot reliably tell that something is covering the mouth.

## Tests

    node --test test/*.test.cjs test/*.test.mjs

This runs every test, including the three browser tests (`test/ui.test.cjs`, `test/face-ui.test.cjs`, `test/shotlist-ui.test.cjs`; they need Chromium and
`playwright-core`, see `.github/workflows/tests.yml`). The face-sheet tests only use the local files; none uses the network.

`src/vendor/mp4-muxer.min.js` is mp4-muxer 5.2.2 by Vanilagy (MIT, see `src/vendor/mp4-muxer.LICENSE`).

Licence: MIT.

## Final test (one small paid test)

A collapsed card on the Remake page (below the Memory block) lets the owner run ONE small paid test from inside Remake: their own
short source clip plus one character picture, optionally one 5 s Wan clip first (Alibaba, about $0.18), then one character swap on
MiniMax H3 "Model A" (their own Modal app, estimated about $0.40, never read from a bill). The card shows the cost in plain English,
needs a ticked consent box, and the button stays off until both files are chosen; nothing runs by itself, nothing is retried, and the
first failure (including the 451 territory refusal) stops the run. The upload is a multipart form sent through `apiRaw`, built in
`src/finaltest.js` the same way the Syok Swap page does it. Tests: `test/finaltest.test.cjs` and the card steps in `test/ui.test.cjs`.
