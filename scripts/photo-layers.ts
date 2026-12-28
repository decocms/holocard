// Owner only: draws the photo of an azulejo card as layers, through the admin MCP.
//   HOLOCARD_MCP_URL=https://holocard.page/mcp HOLOCARD_MCP_TOKEN=… \
//     bun run scripts/photo-layers.ts --id <card id> --dir <folder with layout.json and its files>
// --off takes the layers off. The token comes from the environment, never from an argument.
import { resolve } from "node:path";
import { PhotoLayersSchema } from "../src/core/types";

const argument = (name: string) => {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
};
const id = argument("id");
const dir = argument("dir");
const url = process.env.HOLOCARD_MCP_URL;
const token = process.env.HOLOCARD_MCP_TOKEN;
if (!id || (!dir && !process.argv.includes("--off")) || !url || !token) {
  console.error("Usage: HOLOCARD_MCP_URL=… HOLOCARD_MCP_TOKEN=… bun run scripts/photo-layers.ts --id <card id> (--dir <folder> | --off)");
  process.exit(1);
}

let layout = null;
const files: Record<string, string> = {};
if (dir) {
  layout = PhotoLayersSchema.parse(await Bun.file(resolve(dir, "layout.json")).json());
  const names = new Set([layout.back, ...layout.layers.flatMap(({ src, mask, foil }) => [src, mask, foil])]);
  for (const name of names) {
    if (!name || name === "photo" || name === "self") continue;
    files[name] = Buffer.from(await Bun.file(resolve(dir, name)).arrayBuffer()).toString("base64");
  }
}

const response = await fetch(url, {
  method: "POST",
  headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  body: JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "set_photo_layers", arguments: { id, layout, files } },
  }),
});
const answer = (await response.json()) as { error?: { message: string }; result?: { structuredContent: { url: string; photoLayers: unknown } } };
if (!answer.result) throw new Error(answer.error?.message ?? `HTTP ${response.status}`);
console.log(JSON.stringify({ url: answer.result.structuredContent.url, photoLayers: answer.result.structuredContent.photoLayers }, null, 2));
