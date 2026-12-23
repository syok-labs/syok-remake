# Notices

## GNM Head (Google)

The "Face reference sheet" in Syok Remake draws a 3D head with **GNM Head** (v4.0), a parametric human head model released by Google.

- Original: https://github.com/google/GNM (weights: https://huggingface.co/google/gnm-v4)
- Licence: Apache License 2.0. Copyright 2026 Google LLC. The full text is in `gnm/LICENSE-GNM`.

What is in this repository is **derived work**, and it has been changed from Google's original:

- `gnm/gnm.mjs` is a **JavaScript port** of Google's Python code (the head shape, pose correctives, skinning and the two
  "semantic sampler" networks), written so it runs in a browser. It is not Google's code.
- `gnm/data/*` holds Google's model weights **converted and rounded** to make them small enough for a web page:
  the identity basis is stored as int8 (one scale per component), the expression basis and pose correctives as float16
  (expression zeros dropped), and the sampler networks as float32. Measured against Google's original weights the rounding
  costs at most 0.17 mm on any vertex; the JavaScript code matches Google's own code on the same rounded weights to 0.0001 mm.
- `tools/convert_gnm.py` made the data files and `tools/make_golden.py` made `test/golden.json` from Google's own code.
  They are kept for the record and are **not** run by the page or by the tests.

This is an independent project. It is not made, endorsed or supported by Google.

Syok Remake's own code is under the MIT licence (see `LICENSE`). The GNM parts stay under Apache-2.0.

## explainer-video styles list (Starters tab)

The "Explainer film styles" section of the Starters tab lists the 132 Three.js film styles of **explainer-video** (https://github.com/doorlessai/explainer-video, our fork https://github.com/syok-labs/explainer-video). `src/explainer-styles.js` holds only metadata and links: id, title, tagline, category, colour palette and the link to each style's public demo page. No template code, film or music is copied; the demo pages carry their own credits.

MIT License. Copyright (c) 2026 Crazy Mei (@CrazyKaomei / github.com/kaomei).
Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
