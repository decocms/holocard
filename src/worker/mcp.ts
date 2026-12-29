import { BRAND_IDS, isBrandId } from "@/core/brands";
import { CARD_THEMES, isCardTheme, themedManifest } from "@/core/themes";
import {
  CARD_LINK_ICONS,
  CARD_LINK_LABEL_MAX,
  CARD_LINKS_MAX,
  SERVICE_GROUPS_MAX,
  SERVICE_ITEM_MAX,
  SERVICE_ITEMS_MAX,
  SERVICE_TITLE_MAX,
} from "@/core/profissional";
import { CardManifestSchema, cardManifestJsonSchema, OWNER_MESSAGE_MAX } from "@/core/types";

import {
  cardLinksInput,
  createCard,
  deleteCard,
  getMedia,
  getPublicCardById,
  replaceCardPhoto,
  listCards,
  refreshCardHtml,
  resolveOrigin,
  reviseCard,
  setPhotoLayers,
  setSocialImage,
  updateCardManifest,
  updateCardPassword,
  updateCardSlug,
} from "./cards";
import { resumeSales } from "./images";
import { IMPROVE_TOOLS } from "./improve";
import { MCP_APP_MIME, readResource, RESOURCES } from "./mcp-resources";
import { checkOrder, listOrders, refundOrder } from "./pix";
import { track } from "./track";

/** The links under a card, as create_card and update_card take them. */
const cardLinksJsonSchema = {
  type: "array",
  maxItems: CARD_LINKS_MAX,
  description: `Buttons under the card, like a linktree; sites open in a new tab. url: https/http, tel:+55… or mailto:. icon defaults to "link".`,
  items: {
    type: "object",
    additionalProperties: false,
    properties: {
      label: { type: "string", minLength: 1, maxLength: CARD_LINK_LABEL_MAX },
      icon: { type: "string", enum: [...CARD_LINK_ICONS] },
      url: { type: "string", maxLength: 200 },
    },
    required: ["label", "url"],
  },
};


interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: number | string | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  _meta?: { ui?: { resourceUri: string } };
  execute: (env: Env, request: Request, input: Record<string, unknown>) => Promise<unknown>;
}

const tools: ToolDefinition[] = [
  {
    name: "create_card",
    description:
      "Create and publish a personalized holographic card from an HTTPS image URL and a rough message. With theme and message, the words are published as written on an azulejo card (no text model); add brand to put a company's back on it, such as deco.",
    inputSchema: objectSchema(
      {
        imageUrl: { type: "string", description: "Public HTTPS URL for a JPG image. PNG and WebP are refused." },
        prompt: {
          type: "string",
          minLength: 8,
          maxLength: 800,
          description: "Occasion, recipient context, and desired message. Not needed with theme and message.",
        },
        theme: { type: "string", enum: Object.keys(CARD_THEMES), description: "Azulejo theme, such as ano-novo. Publishes message as written." },
        title: { type: "string", maxLength: 60, description: "With theme: the title. Defaults to the theme's." },
        message: { type: "string", minLength: 1, maxLength: OWNER_MESSAGE_MAX, description: "With theme: the words of the card, published as written." },
        brand: { type: "string", enum: [...BRAND_IDS], description: "With theme: a company's back for the card, in place of the holocard one." },
        signature: {
          type: "string",
          maxLength: 60,
          description: "Optional text shown at the bottom, such as 'Com carinho, Ju'.",
        },
        password: {
          type: "string",
          minLength: 8,
          maxLength: 128,
          description: "Password used to reopen the card editor later.",
        },
        consent: {
          type: "boolean",
          description:
            "True only after the person confirmed: 'sou maior de 18 e posso publicar esta foto'. The card is public to anyone with the link.",
        },
        cardLinks: cardLinksJsonSchema,
      },
      ["imageUrl", "password", "consent"],
    ),
    async execute(env, request, input) {
      const imageUrl = requiredString(input.imageUrl, "imageUrl", 2_000);
      const signature =
        typeof input.signature === "string" ? input.signature.trim().slice(0, 60) : "";
      const password = requiredPassword(input.password);
      const cardLinks = cardLinksInput(input.cardLinks);
      if (input.brand !== undefined && !isBrandId(input.brand)) throw new Error(`brand must be one of: ${BRAND_IDS.join(", ")}`);
      if (input.brand !== undefined && input.theme === undefined) throw new Error("brand needs theme and message");
      let words: { prompt: string; manifest?: ReturnType<typeof themedManifest> };
      if (input.theme !== undefined) {
        if (!isCardTheme(input.theme)) throw new Error("theme must be one of the themes listed in the schema");
        const manifest = CardManifestSchema.safeParse(
          themedManifest(input.theme, {
            message: requiredString(input.message, "message", OWNER_MESSAGE_MAX),
            title: typeof input.title === "string" ? input.title : undefined,
            signature,
          }),
        );
        if (!manifest.success) throw new Error("title up to 60 characters, message up to 420");
        words = { prompt: manifest.data.message, manifest: manifest.data };
      } else {
        words = { prompt: requiredString(input.prompt, "prompt", 800) };
      }
      const photo = await downloadImage(env, request, imageUrl);
      // The whole /mcp route is behind the owner's token, so a brand here is the owner's.
      return createCard(env, {
        cardLinks,
        ...words,
        signature,
        password,
        consent: input.consent === true,
        photo,
        origin: resolveOrigin(request, env),
        from: "mcp",
        theme: isCardTheme(input.theme) ? input.theme : undefined,
        brand: isBrandId(input.brand) ? input.brand : undefined,
      });
    },
  },
  {
    name: "revise_card",
    description: "Revise a published card. Each card allows at most two revisions.",
    inputSchema: objectSchema(
      {
        id: { type: "string", description: "Card ID returned by create_card or list_cards." },
        instruction: {
          type: "string",
          minLength: 4,
          maxLength: 400,
          description: "What to change while preserving the known personal facts.",
        },
      },
      ["id", "instruction"],
    ),
    execute: (env, request, input) =>
      reviseCard(env, {
        id: requiredString(input.id, "id", 64),
        instruction: requiredString(input.instruction, "instruction", 400),
        origin: resolveOrigin(request, env),
        ownerOverride: true,
      }),
  },
  {
    name: "update_card",
    description:
      "Save direct text and design edits without consuming an AI revision. Send the whole manifest from get_card with your changes; finishes, links, services, proPix and cardLinks left out stay as they are. cardLinks sets the buttons under any card (null or [] takes them off). On a cartão profissional, services sets the list beside the card ([] takes it off). A Pix key never changes here without editToken, the card's own edit token: with it, proPix {key, name} sets the professional's Pix (key as banks register it: digits, +55 phone, lowercase e-mail or random key) and proPix null takes it off.",
    inputSchema: objectSchema(
      {
        id: { type: "string" },
        manifest: {
          ...cardManifestJsonSchema,
          properties: {
            ...cardManifestJsonSchema.properties,
            message: { type: "string", minLength: 1, maxLength: OWNER_MESSAGE_MAX },
            brand: { type: "string", enum: [...BRAND_IDS], description: "A company's back (azulejo only). Left out: unchanged." },
            services: {
              type: "array",
              maxItems: SERVICE_GROUPS_MAX,
              items: {
                type: "object",
                additionalProperties: false,
                properties: {
                  title: { type: "string", maxLength: SERVICE_TITLE_MAX },
                  items: { type: "array", maxItems: SERVICE_ITEMS_MAX, items: { type: "string", maxLength: SERVICE_ITEM_MAX } },
                },
                required: ["title", "items"],
              },
            },
            cardLinks: { ...cardLinksJsonSchema, type: ["array", "null"] },
            proPix: {
              type: ["object", "null"],
              additionalProperties: false,
              properties: { key: { type: "string" }, name: { type: "string", maxLength: 60 } },
              required: ["key", "name"],
            },
          },
        },
        editToken: { type: "string" },
      },
      ["id", "manifest"],
    ),
    execute: (env, request, input) => {
      const editToken = input.editToken === undefined ? "" : requiredString(input.editToken, "editToken", 200);
      return updateCardManifest(env, {
        id: requiredString(input.id, "id", 64),
        manifest:
          input.manifest && typeof input.manifest === "object" && "cardLinks" in input.manifest
            ? { ...input.manifest, cardLinks: cardLinksInput(input.manifest.cardLinks) }
            : input.manifest,
        origin: resolveOrigin(request, env),
        ...(editToken ? { editToken } : { ownerOverride: true }),
      });
    },
  },
  {
    name: "set_social_image",
    description: "Replace a card's 1200x630 social preview JPEG without its edit token.",
    inputSchema: objectSchema(
      {
        id: { type: "string" },
        base64Jpeg: {
          type: "string",
          description: "Base64-encoded JPEG bytes, without a data URL prefix.",
        },
      },
      ["id", "base64Jpeg"],
    ),
    execute: (env, request, input) =>
      setSocialImage(
        env,
        requiredString(input.id, "id", 64),
        "",
        decodeBase64Jpeg(requiredString(input.base64Jpeg, "base64Jpeg", 3_000_000)),
        resolveOrigin(request, env),
        true,
      ),
  },
  {
    name: "set_card_photo",
    description:
      "Replace the photo of a published card from an HTTPS JPG URL (this site's own /exemplos/*.jpg and /media/<id>/photo work too). Same id, slug and URL. Moderated like a new card. Resets the photo framing to the default, takes the photo layers off (a custom back and the brand stay) and drops the WhatsApp preview (it falls back to the new photo; send a new one with set_social_image if you want).",
    inputSchema: objectSchema(
      {
        id: { type: "string" },
        imageUrl: { type: "string", description: "Public HTTPS URL for a JPG image. PNG and WebP are refused." },
      },
      ["id", "imageUrl"],
    ),
    execute: async (env, request, input) =>
      replaceCardPhoto(env, {
        id: requiredString(input.id, "id", 64),
        photo: await downloadImage(env, request, requiredString(input.imageUrl, "imageUrl", 2_000)),
        origin: resolveOrigin(request, env),
        ownerOverride: true,
        from: "mcp",
      }),
  },
  {
    name: "set_photo_layers",
    description:
      "Owner only. Draw the photo of an azulejo card as stacked layers (scenery, the person cut out, ornaments in front), each with its own foil and parallax; the rest of the card stays as it is. Upload the files (base64 PNG/JPEG/WebP, named like back.jpg) in the same call or an earlier one, then the layout that names them; 'photo' is the card's own photo. Boxes are [x, y, w, h] in percent of a 400x500 stage, placed in the photo slot like a cover image at vertical position y (0-100). layout null takes the layers off and deletes their files. The WhatsApp preview does not change: send a flat composite with set_social_image.",
    inputSchema: objectSchema(
      {
        id: { type: "string" },
        layout: {
          type: ["object", "null"],
          properties: {
            y: { type: "number", minimum: 0, maximum: 100 },
            layers: {
              type: "array",
              minItems: 1,
              maxItems: 4,
              description: "Back to front.",
              items: {
                type: "object",
                additionalProperties: false,
                properties: {
                  src: { type: "string", description: "A file name, or 'photo'." },
                  mask: { type: "string", description: "Alpha mask file that cuts this layer out." },
                  foil: { type: "string", description: "Alpha mask file of where it shines, or 'self'." },
                  box: { type: "array", items: { type: "number" }, minItems: 4, maxItems: 4 },
                  depth: { type: "number", minimum: 0, maximum: 1 },
                },
                required: ["src", "box", "depth"],
              },
            },
            back: { type: "string", description: "File name of a 5:7 picture for the back of the card. It replaces every holocard mark on the card; the foil shows where it is transparent." },
          },
          required: ["layers"],
        },
        files: {
          type: "object",
          description: "File name -> base64 bytes, without a data URL prefix.",
          additionalProperties: { type: "string" },
        },
      },
      ["id", "layout"],
    ),
    execute: (env, request, input) =>
      setPhotoLayers(env, {
        id: requiredString(input.id, "id", 64),
        layout: input.layout ?? null,
        files: Object.fromEntries(
          // At most three files a layer: each is held decoded in memory until it is stored.
          limitedEntries((input.files ?? {}) as Record<string, unknown>, 12).map(([name, value]) => [
            name,
            decodeBase64(requiredString(value, name, 6_000_000)),
          ]),
        ),
        origin: resolveOrigin(request, env),
      }),
  },
  {
    name: "set_card_password",
    description: "Set or replace the recovery password for an existing card.",
    inputSchema: objectSchema(
      {
        id: { type: "string" },
        password: { type: "string", minLength: 8, maxLength: 128 },
      },
      ["id", "password"],
    ),
    async execute(env, _request, input) {
      const id = requiredString(input.id, "id", 64);
      await updateCardPassword(env, {
        id,
        password: requiredPassword(input.password),
        ownerOverride: true,
      });
      return { updated: true, id };
    },
  },
  {
    name: "update_card_slug",
    description: "Change a card's public URL while preserving the previous URL as a redirect.",
    inputSchema: objectSchema(
      {
        id: { type: "string" },
        slug: { type: "string", minLength: 1, maxLength: 100 },
      },
      ["id", "slug"],
    ),
    execute: (env, request, input) =>
      updateCardSlug(env, {
        id: requiredString(input.id, "id", 64),
        slug: requiredString(input.slug, "slug", 100),
        origin: resolveOrigin(request, env),
        ownerOverride: true,
      }),
  },
  {
    name: "get_card",
    description: "Get a published card, its manifest, share URL, and revision count.",
    inputSchema: objectSchema({ id: { type: "string" } }, ["id"]),
    execute: (env, request, input) =>
      getPublicCardById(env, requiredString(input.id, "id", 64), resolveOrigin(request, env)),
  },
  {
    name: "list_cards",
    description: "List the 50 most recently updated cards.",
    inputSchema: objectSchema({}, []),
    async execute(env, request) {
      // structuredContent must be an object: clients reject a bare list.
      return { cards: await listCards(env, resolveOrigin(request, env)) };
    },
  },
  {
    name: "refresh_card_html",
    description: "Rebuild every stored card with the current HTML template without consuming a revision.",
    inputSchema: objectSchema({}, []),
    execute: (env, request) => refreshCardHtml(env, resolveOrigin(request, env)),
  },
  {
    name: "delete_card",
    description: "Permanently delete a card, its photo, social image, and HTML.",
    inputSchema: objectSchema({ id: { type: "string" } }, ["id"]),
    async execute(env, request, input) {
      const id = requiredString(input.id, "id", 64);
      await deleteCard(env, {
        id,
        origin: resolveOrigin(request, env),
        ownerOverride: true,
      });
      return { deleted: true, id };
    },
  },
  {
    name: "list_orders",
    description:
      "List up to 50 Pix orders, paid ones first, then newest. Dates in ms. credits 0 is the extras of a card, where card_exists 0 means it was deleted. credits 1 or more is a pack of AI pictures: card_id is then a wallet hash, and images_used says how many were made.",
    inputSchema: objectSchema({ card_id: { type: "string", description: "Only the orders of this card." } }, []),
    execute: (env, _request, input) =>
      listOrders(env, input.card_id === undefined ? null : requiredString(input.card_id, "card_id", 64)),
  },
  {
    name: "check_order",
    description:
      "Ask AbacatePay about an order when someone paid and nothing changed. A confirmed payment unlocks the card or the pack of AI pictures, with the same checks as the webhook.",
    inputSchema: objectSchema({ id: { type: "string", description: "Order id from list_orders." } }, ["id"]),
    execute: (env, request, input) =>
      checkOrder(env, requiredString(input.id, "id", 64), resolveOrigin(request, env)),
  },
  {
    name: "refund_order",
    description:
      "Return the whole Pix of a paid order. Moves real money and cannot be undone; a card goes back to the free version, and a pack of AI pictures loses its unused credits. For a pack, tell the owner its images_used from list_orders first. Only call it after the owner approved this exact order.",
    inputSchema: objectSchema(
      {
        id: { type: "string", description: "Order id from list_orders." },
        confirm: { type: "boolean", enum: [true], description: "True only after the owner's explicit yes." },
      },
      ["id", "confirm"],
    ),
    execute: (env, request, input) =>
      refundOrder(env, requiredString(input.id, "id", 64), input.confirm, resolveOrigin(request, env)),
  },
  {
    name: "resume_image_sales",
    description:
      "Sell AI pictures again after the provider refused our key, its limit, our balance or the model. Only call it after the owner fixed that: if it still fails, the next picture stops the sales again.",
    inputSchema: objectSchema({}, []),
    execute: (env) => resumeSales(env),
  },
];

tools.push(...IMPROVE_TOOLS);

const toolByName = Object.fromEntries(tools.map((tool) => [tool.name, tool]));

export async function handleMcp(request: Request, env: Env): Promise<Response> {
  // No SSE stream here. Streamable HTTP clients treat a 200 on GET as a stream that
  // closed and reconnect at once: Claude Code made ~900k GETs/day before this was 405.
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });

  const body = (await request.json().catch(() => null)) as JsonRpcRequest | null;
  if (!body || body.jsonrpc !== "2.0" || !body.method) {
    return Response.json(rpcError(null, -32600, "Invalid Request"), { status: 400 });
  }
  if (body.id === undefined) return new Response(null, { status: 202 });

  const id = body.id ?? null;
  try {
    const result = await dispatch(env, request, body.method, body.params ?? {});
    return Response.json({ jsonrpc: "2.0", id, result });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json(rpcError(id, -32603, message));
  }
}

async function dispatch(
  env: Env,
  request: Request,
  method: string,
  params: Record<string, unknown>,
): Promise<unknown> {
  switch (method) {
    case "initialize":
      return {
        protocolVersion: "2024-11-05",
        capabilities: { tools: { listChanged: false }, resources: {} },
        serverInfo: { name: "holocard", version: "0.1.0" },
        instructions:
          "Crie cartões com create_card, mostre a URL final e lembre que há no máximo duas revisões. Confirme antes de delete_card. Denúncias chegam com o id do cartão em room_read {room: 'denuncias'}.",
      };
    case "ping":
      return {};
    case "tools/list":
      return {
        tools: tools.map(({ name, description, inputSchema, _meta }) => ({
          name,
          description,
          inputSchema,
          ...(_meta ? { _meta } : {}),
        })),
      };
    case "tools/call": {
      const name = requiredString(params.name, "tool name", 80);
      const tool = toolByName[name];
      if (!tool) throw new Error(`Unknown tool: ${name}`);
      const input =
        params.arguments && typeof params.arguments === "object"
          ? (params.arguments as Record<string, unknown>)
          : {};
      await track(env, "mcp_tool_call", { dims: { tool: name } });
      const output = withoutPixKeys(await tool.execute(env, request, input));
      return {
        content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
        structuredContent: output,
        isError: false,
      };
    }
    case "resources/list":
      return {
        resources: RESOURCES.map((r) => ({ ...r, mimeType: MCP_APP_MIME })),
      };
    case "resources/read": {
      const uri = requiredString(params.uri, "resource uri", 200);
      const contents = readResource(uri);
      if (!contents) throw new Error(`Unknown resource: ${uri}`);
      return { contents: [contents] };
    }
    case "prompts/list":
      return { prompts: [] };
    default:
      throw new Error(`Method not found: ${method}`);
  }
}

/** Answers end up in agent transcripts, and a Pix key can be someone's CPF. */
function withoutPixKeys(output: unknown): unknown {
  return JSON.parse(
    JSON.stringify(output ?? null, (name, value) => ((name === "pix" || name === "proPix") && value?.key ? { name: value.name } : value)),
  );
}

function objectSchema(properties: Record<string, unknown>, required: string[]) {
  return { type: "object", properties, required, additionalProperties: false };
}

function requiredString(value: unknown, name: string, maxLength: number): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`Missing ${name}`);
  if (value.length > maxLength) throw new Error(`${name} is too long`);
  return value.trim();
}

function requiredPassword(value: unknown): string {
  const password = requiredString(value, "password", 128);
  if (password.length < 8) throw new Error("password must have at least 8 characters");
  return password;
}

export async function downloadImage(env: Env, request: Request, urlValue: string): Promise<ArrayBuffer> {
  const url = new URL(urlValue);
  // Our own files are read from where they live: a Worker fetching its own domain gets a 522.
  if (url.origin === resolveOrigin(request, env) || url.origin === new URL(request.url).origin) {
    const media = url.pathname.match(/^\/media\/([^/]+)\/(photo|social)$/);
    const response = media
      ? await getMedia(env, media[1], media[2] as "photo" | "social").then((object) => object && new Response(object.body))
      : await env.ASSETS.fetch(new Request(url));
    if (!response?.ok || !response.body) throw new Error(`Could not read ${url.pathname} from this site`);
    return readBounded(response.body, 8 * 1024 * 1024);
  }
  if (url.protocol !== "https:" || isPrivateHost(url.hostname)) {
    throw new Error("imageUrl must be a public HTTPS URL");
  }
  const response = await fetch(url, {
    headers: { accept: "image/jpeg" },
    redirect: "follow",
  });
  if (!response.ok || !response.body) throw new Error(`Could not download image (${response.status})`);
  const declaredSize = Number(response.headers.get("content-length") ?? 0);
  if (declaredSize > 8 * 1024 * 1024) throw new Error("Image must be 8 MB or smaller");
  return readBounded(response.body, 8 * 1024 * 1024);
}

async function readBounded(stream: ReadableStream<Uint8Array>, limit: number): Promise<ArrayBuffer> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error("Image must be 8 MB or smaller");
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const output = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output.buffer;
}

function isPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === "localhost" || lower.endsWith(".local") || lower === "::1") return true;
  const parts = lower.split(".").map(Number);
  if (parts.length !== 4 || parts.some(Number.isNaN)) return false;
  return (
    parts[0] === 10 ||
    parts[0] === 127 ||
    (parts[0] === 169 && parts[1] === 254) ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
    (parts[0] === 192 && parts[1] === 168)
  );
}

function rpcError(id: number | string | null, code: number, message: string) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function limitedEntries(value: Record<string, unknown>, max: number): Array<[string, unknown]> {
  const entries = Object.entries(value);
  if (entries.length > max) throw new Error(`At most ${max} files per call`);
  return entries;
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  if (binary.length > 4 * 1024 * 1024) throw new Error("Each file must be 4 MB or smaller");
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function decodeBase64Jpeg(value: string): ArrayBuffer {
  const binary = atob(value);
  if (binary.length > 2 * 1024 * 1024) throw new Error("Social preview must be 2 MB or smaller");
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new Error("Social preview must be a JPEG");
  }
  return bytes.buffer;
}
