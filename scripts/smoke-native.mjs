import { once } from "node:events";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";

const directory = mkdtempSync(join(tmpdir(), "studio-visual-assets-"));
process.env.STUDIO_VISUAL_ASSETS_DEV_DIR = directory;
async function session(check) {
  const server = await createServer({ mode: "native", optimizeDeps: { noDiscovery: true, include: [] }, server: { hmr: false } });
  try {
    // Reserve a loopback socket without competing with interactive dev sessions.
    const listening = once(server.httpServer, "listening");
    server.httpServer.listen(0, "127.0.0.1");
    await listening;
    const origin = "http://127.0.0.1:" + server.httpServer.address().port;
    await check(async (request, from = origin) => {
      const response = await fetch(origin + "/__studio/visual-assets", {
        method: "POST", headers: { origin: from, "content-type": "application/json" },
        body: JSON.stringify(request), signal: AbortSignal.timeout(8000),
      });
      if (from !== origin) return response.status;
      assert.equal(response.status, 200);
      return response.json();
    });
  } finally { await server.close(); }
}
const base64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRRoAAAAASUVORK5CYII=";
const image = { kind:"addPreview", name:"云海.png", base64 };
const list = { kind:"list", after:0 };
let libraryId, collectionId, assetId;
try {
  await session(async call => {
    assert.equal(await call(list,"https://example.invalid"),403);
    assert.equal((await call({...list,path:"other"})).error,"invalid_request");
    assert.equal((await call({kind:"creation",action:{kind:"submit"}})).error,"invalid_request");
    assert.equal((await call({...image, name:"../data.png"})).error,"invalid_preview");
    assetId = (await call(image)).data.assetId;
    await call({...image,name:"另一张.png"});
    const listing = (await call({...list,duplicatesOnly:true})).data;
    libraryId = listing.libraryId;
    assert.equal(listing.page.assets.length,2);
    const tags = {kind:"setTags",libraryId,assetId,previous:[],tags:["天空"]};
    assert.deepEqual((await call(tags)).data.tags,["天空"]);
    assert.ok((await call({...tags,tags:["冲突"]})).error);
    assert.ok((await call({...tags,libraryId:"other"})).error);
    collectionId = (await call({kind:"changeCollections",libraryId,edit:{kind:"create",name:"自然"}})).data.id;
    assert.ok(collectionId);
    assert.ok((await call({kind:"changeCollections",libraryId,edit:{kind:"membership",id:collectionId,assetId,member:true}})).data);
  });
  await session(async call => {
    const value = (await call({...list, tag:"天空", collectionId,query:"云"})).data;
    assert.equal(value.libraryId,libraryId);
    assert.equal(value.page.assets.length,1);
    assert.deepEqual(value.page.assets[0].tags,["天空"]);
    assert.deepEqual(value.page.assets[0].collectionIds,[collectionId]);
    const ticket = (await call({kind:"preview",libraryId,assetId,revision:1})).data;
    assert.equal((await call({kind:"readPreview",handle:ticket.handle})).data.base64,base64);
    assert.equal((await call({kind:"searchConcepts",query:"天空",concepts:[],libraryId})).data.matches[0].id,assetId);

    // A stand-in for separately extracted text. Neither preview runs through OCR.
    const phrase = "设备巡检记录";
    async function checkSearch(stage, mode, request, expectedIds) {
      const start = performance.now();
      const { data, error } = await call(request);
      const roundTripMs = performance.now() - start;
      assert.equal(error, undefined);
      const rows = request.kind === "list" ? data.page.assets : data.matches;
      const ids = rows.map(row => row.id);
      assert.deepEqual(ids, expectedIds, `${stage} / ${mode}`);
      console.log(JSON.stringify({ stage, mode, term: request.query ?? request.tag, ids,
        roundTripMs: Number(roundTripMs.toFixed(2)) }));
    }
    async function checkPhrase(stage, expectedIds) {
      await checkSearch(stage, "filename", { ...list, query: phrase }, []);
      await checkSearch(stage, "tag", { ...list, tag: phrase }, expectedIds);
      await checkSearch(stage, "local ranking", {
        kind: "searchConcepts", libraryId, query: phrase, concepts: [],
      }, expectedIds);
    }
    const edit = { kind: "setTags", libraryId, assetId };
    const original = value.page.assets[0].tags;
    const tagged = [...original, phrase];
    await checkSearch("control", "filename", { ...list, query: "云海" }, [assetId]);
    await checkPhrase("before tag", []);
    assert.ok((await call({ ...edit, previous: original, tags: tagged })).data);
    await checkPhrase("tag added", [assetId]);
    assert.ok((await call({ ...edit, previous: tagged, tags: original })).data);
    await checkPhrase("tag removed", []);

    // Eight catalog rows share one tiny PNG. This checks the actual local index
    // independently of model expansion or recognition quality.
    const added = [];
    for (const name of ["云海日出.png", "山顶日出.png", "海湾.png", "账单.png", "备份.png", "海湾.png"]) {
      const { data } = await call({ ...image, name });
      added.push(data.assetId);
    }
    const [sunrise, mountain, cove, bill, backup, copy] = added;
    await call({ ...edit, assetId: backup, previous: [], tags: ["账单"] });
    assert.equal((await call(list)).data.page.assets.length, 8);
    for (const [query, expected] of [
      ["云海", [assetId, sunrise]],
      ["日出", [sunrise, mountain]],
      ["海湾", [cove, copy]],
      ["账单", [bill, backup]],
      ["天空", [assetId]],
      [phrase, []],
    ]) {
      await checkSearch("8 synthetic records", "local ranking", {
        kind: "searchConcepts", libraryId, query, concepts: [],
      }, expected);
    }
  });
  console.log("Verified preview persistence, duplicate search, tags, collections, scope and stale-write checks");
} finally {
  rmSync(directory, {recursive:true,force:true,maxRetries:5});
}
