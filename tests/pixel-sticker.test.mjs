import assert from "node:assert/strict";
import { parsePixels, drawPixels, pixelStickerHelp, pixelStickerRE } from "../src/lib/pixelSticker.mjs";

const art = parsePixels([...pixelStickerHelp.matchAll(pixelStickerRE)].at(-1)[1]);
assert.equal(art.name, "红心");
for (const data of ["空|ffffff|...", "越界|ffffff|2", "大|abcdef|" + "1".repeat(33), "错|red|1", "错|123456|<svg>"]) {
  assert.equal(parsePixels(data), null);
}
let count = 0;
globalThis.document = { createElement: () => ({
  getContext: () => ({ translate() {}, fillRect() { count++; } }),
  toBlob: (done, type) => done(type),
}) };
assert.equal(await drawPixels(art), "image/png");
assert.equal(count, 27);
