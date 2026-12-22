import { expect, it } from "vitest";
import { memory } from "./library";

it("keeps thumbnail matches, labels and memberships isolated and rejects stale edits", async () => {
  const db = memory();
  const list = {kind:"list",after:0} as const;
  const image = {kind:"addPreview",name:"溪谷.png",base64:"aGVsbG8="} as const;
  await db(image);
  await db({...image,name:"峡谷.png"});
  const page = await db({...list,duplicatesOnly:true}) as {libraryId:string;page:{assets:unknown[]}};
  expect(page.page.assets).toHaveLength(2);
  const {libraryId} = page;
  const change = { kind:"setTags" as const, libraryId, assetId:1, tags:["风景"], previous:[] };
  await db(change);
  await expect(db(change)).rejects.toThrow("visual_assets_tags_changed");
  await expect(db({...change,libraryId:"unrelated"})).rejects.toThrow("visual_assets_library_changed");
  const {id} = await db({kind:"changeCollections",libraryId,edit:{kind:"create",name:"灵感"}}) as {id:string};
  await db({kind:"changeCollections",libraryId,edit:{kind:"membership",id,member:true,assetId:1}});
  expect(await db({...list,tag:"风景",query:"谷",collectionId:id})).toMatchObject({page:{assets:[{name:"溪谷.png"}]}});
  expect(await memory()(list)).toMatchObject({page:{assets:[]}});
});
