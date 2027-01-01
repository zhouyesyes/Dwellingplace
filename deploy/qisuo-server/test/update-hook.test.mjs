import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { updateHook } from "../update-hook.mjs";

test("only signed main pushes wake the updater, coalescing pending events", async t => {
  const dir = mkdtempSync(tmpdir() + "/qisuo-hook-");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const key = dir + "/secret";
  const pending = dir + "/pending";
  async function send(fields = {}, event = "push", secret = "test") {
    const raw = Buffer.from(JSON.stringify({
      repository: { full_name: "zhouyesyes/Dwellingplace" },
      ref: "refs/heads/main", after: "1".repeat(40), ...fields
    }));
    const req = Readable.from([raw]);
    req.method = "POST";
    req.headers = {
      "x-github-event": event,
      "x-hub-signature-256": "sha256=" + createHmac("sha256", secret).update(raw).digest("hex")
    };
    return updateHook(req, { writeHead: code => ({ end: () => code }) }, dir, key);
  }
  assert.equal(await send(), 404);
  writeFileSync(key, "test\n");
  assert.equal(await send({}, "push", "wrong"), 401);
  assert.equal(await send({}, "ping"), 204);
  assert.equal(await send({ ref: "refs/heads/dev" }), 204);
  assert.equal(await send({ deleted: true }), 204);
  assert.equal(await send({ repository: {} }), 403);
  assert.equal(await send({ large: "a".repeat(2097152) }), 413);
  assert.ok(!existsSync(pending));
  assert.equal(await send(), 202);
  assert.ok(existsSync(pending));
  assert.equal(await send({ after: "2".repeat(40) }), 202);
  rmSync(pending);
  assert.equal(await send(), 202);
  assert.ok(existsSync(pending));
});
