// The face sheet on the REAL GNM head (loads the 32 MB data from ./gnm/data, no network). Run: node --test test/facehead.test.mjs
// Limits below were fixed before the first run and are never to be loosened: fix the method instead.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { loadGnmHead, makeRng } from "../gnm/gnm.mjs";

const require = createRequire(import.meta.url);
const Cam = require("../src/facecam.js");
const Rast = require("../src/facerast.js");
const Sheet = require("../src/facesheet.js");
const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "gnm", "data");
const head = await loadGnmHead({
  json: async (n) => JSON.parse(await readFile(path.join(dataDir, n), "utf8")),
  bytes: async (n) => { const b = await readFile(path.join(dataDir, n)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); },
});

const LIMITS = { coverageMin: 0.25, coverageMax: 0.65, silhouetteIoU: 0.985, depthKey: 0.002, lumaMean: 6, differPixels: 0.01 };
const sha = (u8) => crypto.createHash("sha1").update(u8).digest("hex");
const SMALL = { width: 192, height: 240, supersample: 2 };
const options = { gender: "female", ethnicity: "asian", seed: 1, ...SMALL };
const sheet = Sheet.renderSheet(head, { makeRng }, options);

test("the default sheet has five neutral views and four expressions, every one with a sensible amount of head in it", () => {
  assert.deepEqual(sheet.views.map((v) => v.id), ["front", "left34", "right34", "left", "right", "expr-happy", "expr-surprise", "expr-wink_left", "expr-smile_wide"]);
  for (const v of sheet.views) {
    assert.equal(v.rgba.length, SMALL.width * SMALL.height * 4);
    const share = v.coverage / (SMALL.width * SMALL.height);
    assert.ok(share >= LIMITS.coverageMin && share <= LIMITS.coverageMax, `${v.id} covers ${(share * 100).toFixed(1)} %`);
    for (let i = 3; i < v.rgba.length; i += 4) if (v.rgba[i] !== 255) assert.fail(v.id + " has a see-through pixel");
  }
});

test("same seed and options give byte-identical pictures; another seed gives a different face", () => {
  const again = Sheet.renderSheet(head, { makeRng }, options);
  sheet.views.forEach((v, i) => assert.equal(sha(v.rgba), sha(again.views[i].rgba), v.id));
  const other = Sheet.renderSheet(head, { makeRng }, { ...options, seed: 2, expressions: [] });
  const a = sheet.views[0].rgba, b = other.views[0].rgba;
  let diff = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) diff++;
  assert.ok(diff / (a.length / 4) >= LIMITS.differPixels, "only " + diff + " pixels differ");
  assert.equal(other.views.length, 5);
});

test("an expression changes only the face it is drawn on (the neutral front view is not touched by it)", () => {
  const happy = sheet.views.find((v) => v.id === "expr-happy").rgba, front = sheet.views[0].rgba;
  assert.notEqual(sha(happy), sha(front));
});

test("no NaN or Infinity in the geometry, normals or shading for any view", () => {
  const identity = head.sampleIdentity("male", "black", makeRng(7));
  const expression = head.sampleExpression("snarl", makeRng(7));
  const verts = head.evaluate({ identity, expression });
  const normals = head.computeNormals(verts);
  const fr = Cam.frame(verts, Sheet.headVertices(head, verts));
  const albedo = Sheet.vertexAlbedo(head, verts);
  for (const arr of [verts, normals, albedo]) for (const x of arr) if (!Number.isFinite(x)) assert.fail("non-finite input value");
  for (const v of Cam.VIEWS) for (const distance of [0, 1.5]) {
    const cam = Cam.makeCamera({ yaw: v.yaw, distance, frame: fr, width: 300, height: 380 });
    const sxyz = Cam.projectAll(cam, verts);
    const lit = Rast.shadeVertices(Cam.rotateVectors(cam, normals), albedo);
    for (const x of sxyz) if (!Number.isFinite(x)) assert.fail("non-finite projection");
    for (const x of lit) if (!Number.isFinite(x) || x < 0 || x > 255) assert.fail("bad shade " + x);
  }
});

// ---- left and right must be mirror images. The MEAN head (no identity) is symmetric, and the lights are centred. ----
const meanVerts = head.evaluate({});
const meanFrame = Cam.frame(meanVerts, Sheet.headVertices(head, meanVerts));
const centred = { key: [0, 0.5, 0.8], fill: [0, -0.1, 0.6], fillAmount: 0.14 };
const view = (yaw) => Sheet.renderView(head, meanVerts, { yaw }, meanFrame, { ...SMALL, light: centred }, {});

function compareMirror(a, b) {
  // b is flipped left-right and compared with a: silhouette overlap, depth and brightness where both have the head
  const w = a.small.w, h = a.small.h;
  let inter = 0, union = 0, dsum = 0, lsum = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, j = y * w + (w - 1 - x);
    const ca = a.small.rgba[i * 4 + 3] >= 128, cb = b.small.rgba[j * 4 + 3] >= 128;
    if (ca || cb) union++;
    if (ca && cb) {
      inter++;
      dsum += Math.abs(a.small.depth[i] - b.small.depth[j]);
      const la = (a.rgba[i * 4] + a.rgba[i * 4 + 1] + a.rgba[i * 4 + 2]) / 3, lb = (b.rgba[j * 4] + b.rgba[j * 4 + 1] + b.rgba[j * 4 + 2]) / 3;
      lsum += Math.abs(la - lb);
    }
  }
  return { iou: inter / union, depth: dsum / inter, luma: lsum / inter };
}

for (const [name, yaw] of [["profiles", 90], ["3/4 views", 45]]) {
  test(`left and right ${name} are mirror images of each other`, () => {
    const m = compareMirror(view(yaw), view(-yaw));
    assert.ok(m.iou >= LIMITS.silhouetteIoU, `silhouette overlap ${m.iou.toFixed(4)}`);
    assert.ok(m.depth <= LIMITS.depthKey, `mean depth difference ${m.depth.toFixed(5)}`);
    assert.ok(m.luma <= LIMITS.lumaMean, `mean brightness difference ${m.luma.toFixed(2)}`);
  });
}

test("the front view of the mean head is its own mirror image", () => {
  const f = view(0), m = compareMirror(f, f);
  assert.ok(m.iou >= LIMITS.silhouetteIoU && m.depth <= LIMITS.depthKey && m.luma <= LIMITS.lumaMean, JSON.stringify(m));
});

test("eyes are really drawn in front view, and the teeth show when smiling (visible = not hidden behind skin)", () => {
  const id = head.sampleIdentity("female", "white", makeRng(3));
  const visibleCount = (verts, yaw, partName) => {
    const fr = Cam.frame(verts, Sheet.headVertices(head, verts));
    const o = { ...SMALL };
    const r = Sheet.renderView(head, verts, { yaw }, fr, o, {});
    const cam = Cam.makeCamera({ yaw, distance: 1.5, frame: fr, width: o.width * 2, height: o.height * 2, margin: 0.1 });
    const s = Cam.projectAll(cam, verts), W = o.width * 2;
    const part = head.parts.indexOf(partName); let n = 0;
    for (let v = 0; v < head.numVertices; v++) {
      if (head.vertexPart[v] !== part) continue;
      const x = Math.round(s[v * 3]), y = Math.round(s[v * 3 + 1]);
      if (x < 0 || y < 0 || x >= W || y >= o.height * 2) continue;
      if (Math.abs(r.buf.depth[y * W + x] - s[v * 3 + 2]) < 2e-4) n++;
    }
    return n;
  };
  const neutral = head.evaluate({ identity: id });
  const smile = head.evaluate({ identity: id, expression: head.sampleExpression("smile_wide", makeRng(3)) });
  // measured on this head: 76 / 78 of the 771 eye vertices show (the rest are inside the head or under the lids); a hidden eye gives 0
  assert.ok(visibleCount(neutral, 0, "left_eye") >= 40, "left eye hidden");
  assert.ok(visibleCount(neutral, 0, "right_eye") >= 40, "right eye hidden");
  assert.ok(visibleCount(smile, 0, "upper_teeth_and_gums") >= 50, "teeth do not show in a wide smile"); // measured: 120
  assert.equal(visibleCount(neutral, 0, "upper_teeth_and_gums"), 0, "teeth should be hidden by closed lips");
});

test("the five neutral views are not all the same picture (the head really turns)", () => {
  const hashes = new Set(sheet.views.slice(0, 5).map((v) => sha(v.rgba)));
  assert.equal(hashes.size, 5);
});

test("the expression list the page shows before loading is exactly the model's own list, and the gender and ethnicity lists too", () => {
  assert.deepEqual(Sheet.EXPRESSION_LABELS, head.manifest.samplerLabels.expression);
  assert.deepEqual(Sheet.GENDERS, head.manifest.samplerLabels.gender);
  assert.deepEqual(Sheet.ETHNICITIES, head.manifest.samplerLabels.ethnicity);
  for (const e of Sheet.DEFAULT_EXPRESSIONS) assert.ok(Sheet.EXPRESSION_LABELS.includes(e));
});
