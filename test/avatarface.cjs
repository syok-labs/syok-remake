'use strict';
/* Test data: a head in centimetres (x right in the picture, y down, z towards the camera), turned and projected into a frame the way
   MediaPipe's 478 points come back (0 to 1 of the unmirrored picture). `left` is a turn to the person's own left. */
const HEAD = {
  1: [0, 1, 4],        // nose tip
  10: [0, -7, 1],      // forehead
  152: [0, 8, 0],      // chin
  234: [-7, 0, -3],    // cheek edge on the picture's left
  454: [7, 0, -3],
  33: [-4.5, -3, 0],   // outer eye corners
  263: [4.5, -3, 0],
  13: [0, 4.4, 2],     // lips
  14: [0, 5.0, 2],
  61: [-2.6, 4.7, 1],
  291: [2.6, 4.7, 1]
};
function face(o) {
  o = o || {};
  const w = o.w || 1280, h = o.h || 720, size = o.size || 300, cx = o.cx === undefined ? w / 2 : o.cx, cy = o.cy === undefined ? h / 2 : o.cy;
  const yaw = (o.left || 0) * Math.PI / 180, up = (o.up || 0) * Math.PI / 180, k = size / 14;
  const put = ([x, y, z]) => {
    const x1 = x * Math.cos(yaw) + z * Math.sin(yaw), z1 = z * Math.cos(yaw) - x * Math.sin(yaw);
    const y1 = y * Math.cos(up) - z1 * Math.sin(up);
    return { x: (cx + x1 * k) / w, y: (cy + (y1 - 0.5) * k) / h, z: 0 };
  };
  const out = [];
  for (let i = 0; i < 478; i++) out.push(put(HEAD[i] || [0, 0, 0]));
  return out;
}
module.exports = { face };
