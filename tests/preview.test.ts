import { describe, expect, test } from "bun:test";
import { CardManifestSchema } from "../src/core/types";
import { NEW_CAIXINHA } from "../src/client/Caixinha";
import { NEW_PRO } from "../src/client/Profissional";
import { caixinhaShown, previewDocument, proShown, themeShown } from "../src/client/preview";
import { createEnv, events } from "./harness";

const { default: worker } = await import("../src/worker/index");
const ORIGIN = "https://holocard.test";

describe("Ver como chega", () => {
  test("an untouched form shows a made-up card of its kind, with a Pix nobody owns", () => {
    const caixinha = caixinhaShown(NEW_CAIXINHA, false);
    const pro = proShown(NEW_PRO, false);
    const theme = themeShown("aniversario", { message: "", title: "", signature: "" }, false);
    for (const { manifest, example } of [caixinha, pro, theme]) {
      expect(example).toBe(true);
      expect(CardManifestSchema.safeParse(manifest).success).toBe(true);
    }
    expect(caixinha.manifest.pix?.key).toBe("pix@example.com");
    expect(pro.manifest.proPix?.key).toBe("pix@example.com");
    expect(pro.manifest.links?.[0]).toEqual({ kind: "whatsapp", value: "5521900000000" });
    expect(pro.manifest.services?.length).toBe(3);
  });

  test("what the person typed wins, and only a valid key of theirs replaces the example Pix", () => {
    const typed = caixinhaShown({ ...NEW_CAIXINHA, name: "Cida" }, false);
    expect(typed).toMatchObject({ example: false, fakePix: true, manifest: { title: "Cida" } });
    const own = caixinhaShown({ ...NEW_CAIXINHA, name: "Cida", pix: { typed: "cida@example.org", name: "Cida Souza" } }, false);
    expect(own).toMatchObject({ fakePix: false, manifest: { pix: { key: "cida@example.org", name: "Cida Souza" } } });
    expect(proShown({ ...NEW_PRO, name: "Ana" }, false)).toMatchObject({ example: false, manifest: { title: "Ana" } });
    expect(proShown({ ...NEW_PRO, name: "Ana" }, false).manifest.proPix).toBeUndefined();
    expect(themeShown("natal", { message: "", title: "", signature: "" }, true).example).toBe(false);
  });

  test("the page cannot send anything, and typed text stays text", () => {
    const { manifest } = themeShown("natal", { message: "<script>alert(1)</script>", title: "", signature: "" }, false);
    const html = previewDocument(manifest, `${ORIGIN}/exemplos/natal.webp`, ORIGIN);
    const csp = html.match(/<head>\s*<meta http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
    expect(csp).toContain("connect-src 'none'");
    expect(csp).toContain("form-action 'none'");
    expect(html).not.toContain("<script>alert(1)");
    expect(html).toContain("&lt;script&gt;alert(1)");
    expect(html).not.toContain(`class="card-actions"`);
    expect(html).toContain(`closest?.("a[href]") && event.preventDefault()`);
  });

  test("the photo, a data URL, is written into the page once", () => {
    const { manifest } = themeShown("natal", { message: "", title: "", signature: "" }, true);
    const html = previewDocument(manifest, "data:image/jpeg;base64,FOTO", ORIGIN);
    expect(html.split("FOTO").length - 1).toBe(1);
  });

  test("preview_open and agent_prompt_copy are counted by kind, anything else read as unknown", async () => {
    const { env, db } = createEnv();
    const pending: Array<Promise<unknown>> = [];
    const context = { waitUntil: (work: Promise<unknown>) => pending.push(work), passThroughOnException() {} };
    for (const body of [
      { name: "preview_open", path: "/caixinha", from: "caixinha", kind: "caixinha", content: "example" },
      { name: "preview_open", path: "/", from: "home", kind: "<b>", content: "x" },
      { name: "agent_prompt_copy", path: "/profissional", from: "profissional", kind: "profissional", content: "x" },
    ]) {
      const request = new Request(`${ORIGIN}/e`, { method: "POST", body: JSON.stringify(body) });
      const response = await worker.fetch(request, env, context as unknown as ExecutionContext);
      expect(response.status).toBe(200);
    }
    await Promise.all(pending);
    expect(events(db, "preview_open").map(({ dims }) => JSON.parse(dims ?? "{}"))).toMatchObject([
      { from: "caixinha", kind: "caixinha", content: "example" },
      { from: "home", kind: "unknown", content: "unknown" },
    ]);
    const [copied] = events(db, "agent_prompt_copy").map(({ dims }) => JSON.parse(dims ?? "{}"));
    expect(copied).toMatchObject({ from: "profissional", kind: "profissional" });
    expect(copied).not.toHaveProperty("content");
  });
});
