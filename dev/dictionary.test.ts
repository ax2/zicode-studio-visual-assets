import { expect, it } from "vitest";
import { t } from "@zicode/studio-sdk";
import shared from "../sdk/shared.json";
import visual from "../zh-CN.js";

it("keeps application translations separate from the shared Studio dictionary", () => {
  const duplicates = Object.keys(visual).filter(key => Object.hasOwn(shared, key));
  expect(duplicates).toEqual([]);
});

it("uses the Studio PNG download label", () => {
  expect(t("Download PNG", "zh-CN")).toBe("下载 PNG 图片");
});

it("uses the shared unavailable label in model settings", () => {
  expect(t("Unavailable", "zh-CN")).toBe("不可用");
  expect(t("Unavailable", "en")).toBe("Unavailable");
});
