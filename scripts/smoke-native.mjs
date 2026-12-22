import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";

const directory = mkdtempSync(join(tmpdir(), "studio-visual-assets-"));
process.env.STUDIO_VISUAL_ASSETS_DEV_DIR = directory;
async function session(check) {
  const server = await createServer({ mode: "native", optimizeDeps: { noDiscovery: true, include: [] }, server: { port: 0 } });
  try {
    await server.listen();
    const origin = server.resolvedUrls.local[0].replace(/\/$/, "");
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
  });
  console.log("Verified preview persistence, duplicate search, tags, collections, scope and stale-write checks");
} finally {
  rmSync(directory, {recursive:true,force:true,maxRetries:5});
}
