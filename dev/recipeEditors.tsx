import { createRoot } from "react-dom/client";
import { GenerationRecipes } from "../src/GenerationRecipes";
import { recipeDemo, sampleCharacter } from "./recipeDemo";
import "./recipe-editors.css";

export function openRecipeEditors(container: HTMLElement, zh: boolean) {
  const request = recipeDemo(zh);
  const root = createRoot(container);
  root.render(
    <div className="visual-assets-root">
      <div className="visual-assets-main visual-assets-shell demo-recipes">
        <h1>{zh ? "两人编辑同一配方" : "Two editors, one recipe"}</h1>
        <p>{zh
          ? "在 A 和 B 中分别展开「生成配方」，都选择「河岸」。各自修改提示词，先保存 B，再保存 A。"
          : "Open Generation recipes in both editors and choose Riverside in each. Edit both prompts. Save B first, then A."}</p>
        <p className="ui-muted">{zh
          ? "检查 A 的草稿和 B 保存的版本。载入新版会替换 A 的草稿。"
          : "Compare A’s draft with B’s saved version. Loading the latest version replaces A’s draft."}</p>
        <div className="demo-recipe-editors">
          {["A", "B"].map((id) => (
            <section key={id} aria-labelledby={"editor-" + id}>
              <h2 id={"editor-" + id}>{zh ? "编辑器 " : "Editor "}{id}</h2>
              <GenerationRecipes id={sampleCharacter} disabled={false} request={request} />
            </section>
          ))}
        </div>
      </div>
    </div>,
  );
  return () => root.unmount();
}
