import test from "node:test";
import assert from "node:assert/strict";
import { appAsset, category, bytes, speechKey } from "../src/lib/localStorageUsage.js";

test("只选择本应用目录下的静态资源",()=>{
  const base="https://example.org/app/#/settings/data";
  assert.ok(appAsset("https://example.org/app/assets/vendor.js",base));
  for (const path of ["https://elsewhere.org/app/assets/a","https://example.org/assets/a","https://example.org/app/sync"]) assert.ok(!appAsset(path,base));
});
test("朗读缓存和嵌套的迁移备份分开处理",()=>{
  assert.ok(speechKey("sync:tts:x"));
  for(const k of ["sync:conf","sync:backup:premigrate","sync:dirty","img:ab","msgs:ab","note:a"]) assert.ok(!speechKey(k));
  assert.equal(category("sync:backup:premigrate"),"迁移与恢复备份");
  assert.ok(bytes({entries:[["img:a",new Blob([new Uint8Array(1024)])]]})>=1024);
});
