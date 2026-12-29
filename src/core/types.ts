import { z } from "zod";
import { BRAND_IDS } from "./brands";
import { brText, storedPixKey } from "./brcode";
import {
  CARD_LINK_ICONS,
  CARD_LINK_LABEL_MAX,
  CARD_LINKS_MAX,
  LINK_KINDS,
  readCardLinkUrl,
  readLink,
  SERVICE_GROUPS_MAX,
  SERVICE_ITEM_MAX,
  SERVICE_ITEMS_MAX,
  SERVICE_TITLE_MAX,
} from "./profissional";

/** What the text model may choose from. The site makes every new card with azulejo. */
const MODEL_TEMPLATES = ["aurora", "confetti", "keepsake"] as const;
export const MODEL_ACCENTS = ["rose", "aqua", "sun", "violet", "mint", "natal", "custom"] as const;
export const CARD_TEMPLATES = [...MODEL_TEMPLATES, "azulejo"] as const;
/** The dates of the year have their own tiles; the text model and the older templates keep to MODEL_ACCENTS. */
export const CARD_ACCENTS = [
  ...MODEL_ACCENTS,
  "caixinha",
  "carnaval",
  "pascoa",
  "maes",
  "namorados",
  "junina",
  "pais",
  "criancas",
] as const;
export const CARD_FRAMES = ["silver", "gold", "prism", "ink", "copper", "pearl"] as const;
export const CARD_PATTERNS = ["none", "rays", "grid", "sparkles", "waves", "stars"] as const;
/** Paid extras. They only show on a card whose Pix was confirmed. */
export const CARD_FINISHES = ["snow", "frame"] as const;
export const PRICE_CENTS = 990;
/** Pictures made by AI, one credit each. */
export const IMAGE_PACKS = [
  { images: 1, cents: 200 },
  { images: 7, cents: 1000 },
  { images: 15, cents: 2000 },
] as const;
export const IMAGE_PROMPT_MAX = 300;
/** A drawn picture that the safety check refuses gives the credit back this many times in each pack. */
export const IMAGE_REFUSALS = 3;
/** Pictures and requests are erased after this. Credits never expire. */
export const IMAGE_DAYS = 30;

const PixSchema = z.object({
  key: z.string().refine((key) => storedPixKey(key) !== undefined),
  /** Who the payer should see in the bank app. */
  name: z.string().trim().min(1).max(60).refine((name) => brText(name, 25) !== ""),
});

/** One line of the list beside a cartão profissional. */
const ServiceLine = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\r\n]+$/);

/** The links under any card. Each url is stored as readCardLinkUrl reads it, so the page builds safe links. */
export const CardLinksSchema = z
  .array(
    z.object({
      label: ServiceLine(CARD_LINK_LABEL_MAX),
      icon: z.enum(CARD_LINK_ICONS).default("link"),
      url: z.string().refine((url) => readCardLinkUrl(url) === url),
    }),
  )
  .max(CARD_LINKS_MAX);

/** What anyone can write. The owner can go further over the admin MCP, up to OWNER_MESSAGE_MAX. */
export const MESSAGE_MAX = 320;
export const OWNER_MESSAGE_MAX = 420;

export const CardManifestSchema = z.object({
  version: z.literal(1).default(1),
  locale: z.string().regex(/^[a-z]{2,3}(?:-[A-Z]{2})?$/).default("pt-BR"),
  template: z.enum(CARD_TEMPLATES).default("aurora"),
  accent: z.enum(CARD_ACCENTS).default("rose"),
  customColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#e72e83"),
  frame: z.enum(CARD_FRAMES).default("silver"),
  pattern: z.enum(CARD_PATTERNS).default("none"),
  title: z.string().trim().min(1).max(60),
  message: z.string().trim().min(1).max(OWNER_MESSAGE_MAX),
  signature: z.string().trim().max(60).default(""),
  occasion: z.string().trim().min(1).max(40),
  photoHeight: z.number().int().min(42).max(68).default(56),
  photoPositionX: z.number().int().min(0).max(100).default(50),
  photoPositionY: z.number().int().min(0).max(100).default(50),
  // Not in cardManifestJsonSchema: the model does not choose paid extras.
  finishes: z.array(z.enum(CARD_FINISHES)).max(CARD_FINISHES.length).optional(),
  // Only on a caixinha. Not in cardManifestJsonSchema either: no model sees or writes a Pix key.
  pix: PixSchema.optional(),
  // Only on a cartão profissional, whose page opens straight to these. Not in cardManifestJsonSchema:
  // no model writes a phone or a URL. Each value is stored as readLink reads it, so the page builds safe links.
  links: z
    .array(
      z
        .object({ kind: z.enum(LINK_KINDS), value: z.string() })
        .refine(({ kind, value }) => readLink(kind, value) === value),
    )
    .max(LINK_KINDS.length)
    .refine((links) => new Set(links.map(({ kind }) => kind)).size === links.length)
    .optional(),
  // Only on a cartão profissional, beside links: the professional's own Pix, shown as a QR code.
  // Not a caixinha: nothing here asks for a tip. Null in an edit takes it off.
  proPix: PixSchema.nullable().optional(),
  // Only on a cartão profissional: groups such as "Serviços" or "Onde atendo", one bullet per item.
  services: z
    .array(
      z.object({
        title: ServiceLine(SERVICE_TITLE_MAX),
        items: z.array(ServiceLine(SERVICE_ITEM_MAX)).min(1).max(SERVICE_ITEMS_MAX),
      }),
    )
    .max(SERVICE_GROUPS_MAX)
    .nullable()
    .optional(),
  // A company's back (brands.ts), azulejo only. Not in cardManifestJsonSchema: only the owner sets it,
  // and createCard, reviseCard and updateCardManifest keep anyone else from changing it.
  brand: z.enum(BRAND_IDS).optional(),
  // Any card: buttons under it, like a linktree. Not in cardManifestJsonSchema: the text model never
  // writes a URL. Null in an edit takes them off.
  cardLinks: CardLinksSchema.nullable().optional(),
});

export type CardManifest = z.infer<typeof CardManifestSchema>;

export const cardManifestJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    version: { type: "number", enum: [1] },
    locale: { type: "string", pattern: "^[a-z]{2,3}(?:-[A-Z]{2})?$" },
    template: { type: "string", enum: [...MODEL_TEMPLATES] },
    accent: { type: "string", enum: [...MODEL_ACCENTS] },
    customColor: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
    frame: { type: "string", enum: [...CARD_FRAMES] },
    pattern: { type: "string", enum: [...CARD_PATTERNS] },
    title: { type: "string", minLength: 1, maxLength: 60 },
    message: { type: "string", minLength: 1, maxLength: MESSAGE_MAX },
    signature: { type: "string", maxLength: 60 },
    occasion: { type: "string", minLength: 1, maxLength: 40 },
    photoHeight: { type: "integer", minimum: 42, maximum: 68 },
    photoPositionX: { type: "integer", minimum: 0, maximum: 100 },
    photoPositionY: { type: "integer", minimum: 0, maximum: 100 },
  },
  required: [
    "version",
    "locale",
    "template",
    "accent",
    "customColor",
    "frame",
    "pattern",
    "title",
    "message",
    "signature",
    "occasion",
    "photoHeight",
    "photoPositionX",
    "photoPositionY",
  ],
} as const;

export interface StoredCard {
  id: string;
  slug: string;
  manifest: CardManifest;
  photoKey: string;
  socialKey: string | null;
  revisionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicCard extends StoredCard {
  url: string;
  photoUrl: string;
  socialImageUrl: string;
  /** No seal, and the paid finishes are available. */
  paid: boolean;
}

/** The site matches this text to offer the way back in. */
export const INVALID_KEY = "Seu acesso a este cartão venceu. Abra de novo com o link e a senha.";

/** The only events a browser may record through POST /e. The rest is server-side. */
export const CLIENT_EVENTS = [
  "creator_start",
  "agent_prompt_copy",
  "share_whatsapp",
  "card_open",
  "card_cta_click",
  "report_click",
  "pix_copy",
  "image_offer",
  "image_used",
  "link_click",
  "motion_permission",
  "preview_open",
] as const;

export type ClientEvent = (typeof CLIENT_EVENTS)[number];

/** A file of the layers, as stored next to the card. "photo" is the card's own photo. */
const LayerFile = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}\.(?:png|jpe?g|webp)$/);
const Percent = z.number().min(-200).max(300);

/**
 * The photo of an azulejo card drawn as stacked layers (scenery, the person cut out, ornaments in
 * front), each with its own foil and depth. Only the owner sets it, never the person or a model:
 * it lives in R2 beside the card (cards/<id>/layers/layout.json), not in the manifest.
 * Boxes are in percent of a 4:5 stage as wide as the photo, placed in the photo like a cover
 * image whose vertical position is `y` (0 top, 100 bottom). No layers and only a `back` is a card
 * whose photo is flat but whose back is its own (what a photo swap leaves).
 */
export const PhotoLayersSchema = z.object({
  /** Set by the server on every save: the layer URLs change with it. */
  v: z.string().regex(/^[a-z0-9]{1,16}$/).default("0"),
  y: z.number().min(0).max(100).default(50),
  layers: z
    .array(
      z.object({
        src: z.union([z.literal("photo"), LayerFile]),
        /** Alpha mask that cuts the layer out. */
        mask: LayerFile.optional(),
        /** Where it shines: an alpha mask, or "self" for all of the layer that shows. */
        foil: z.union([z.literal("self"), LayerFile]).optional(),
        box: z.tuple([Percent, Percent, Percent, Percent]),
        /** 0 stays put, 1 moves the most when the card tilts. */
        depth: z.number().min(0).max(1),
      }),
    )
    .max(4),
  /** A 5:7 picture for the back of the card, in place of ours: the card then carries no holocard mark. The foil shows where it is transparent. */
  back: LayerFile.optional(),
});

export type PhotoLayers = z.infer<typeof PhotoLayersSchema>;
