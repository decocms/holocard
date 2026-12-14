// The image WhatsApp shows with the link: the card opened wide, big enough to be known by its
// tiles and its title at the size of a thumb.
import { azulejoColors, azulejoField, showsOccasion } from "@/core/azulejo";
import type { CardManifest } from "@/core/types";

const TILE = 126; // 630 / 5
const LEFT = -30; // ten tiles over 1200, cut at both ends
const WORDS = { x: LEFT + 5 * TILE, y: TILE, width: 4 * TILE, height: 3 * TILE, padding: 30 };
const ROOM = WORDS.width - 2 * WORDS.padding;
// The keywords of the width axis, the only ones a canvas takes everywhere.
const STRETCHES = [
  "extra-expanded",
  "expanded",
  "semi-expanded",
  "normal",
  "semi-condensed",
  "condensed",
  "extra-condensed",
  "ultra-condensed",
];

export async function drawAzulejoPreview(
  context: CanvasRenderingContext2D,
  photo: ImageBitmap,
  manifest: CardManifest,
  paid: boolean,
): Promise<void> {
  const colors = azulejoColors(manifest);
  const tiles = new Image();
  tiles.src = `data:image/svg+xml,${encodeURIComponent(azulejoField(manifest))}`;
  await Promise.all([
    tiles.decode(),
    // The system font stands in when it does not arrive.
    document.fonts.load("880 60px Anybody", manifest.title + manifest.message).catch(() => undefined),
  ]);
  const font = (size: number, weight: number, stretch = "normal") =>
    `${weight} ${stretch} ${size}px Anybody, system-ui, sans-serif`;
  const block = (color: string, x: number, y: number, width: number, height: number) => {
    context.fillStyle = color;
    context.fillRect(x, y, width, height);
  };

  // Foil first: the drawing over it has the holes.
  const foil = context.createLinearGradient(600, 0, 1200, 630);
  ["#ff9cc4", "#ffd08a", "#f2f08a", "#8ef0bd", "#8fdcff", "#b3a6ff", "#ff9be0", "#ffd590", "#8ff0c8"].forEach(
    (color, index, all) => foil.addColorStop(index / (all.length - 1), color),
  );
  context.fillStyle = foil;
  context.fillRect(0, 0, 1200, 630);
  context.fillStyle = "rgb(255 255 255 / 0.6)";
  for (let x = -600; x < 1200; x += 150) {
    context.beginPath();
    context.moveTo(x, 630);
    context.lineTo(x + 294, 0);
    context.lineTo(x + 330, 0);
    context.lineTo(x + 36, 630);
    context.fill();
  }
  context.drawImage(tiles, LEFT, 0, 10 * TILE, 5 * TILE);

  // A wide photo also takes the first column: fewer people cut at its ends.
  const wide = photo.width > photo.height * 1.6;
  const frame = wide ? { x: LEFT, width: 5 * TILE } : { x: LEFT + TILE, width: 4 * TILE };
  const scale = Math.max(frame.width / photo.width, 630 / photo.height);
  const [width, height] = [photo.width * scale, photo.height * scale];
  context.save();
  context.beginPath();
  context.rect(frame.x, 0, frame.width, 630);
  context.clip();
  context.drawImage(
    photo,
    frame.x + (frame.width - width) * (manifest.photoPositionX / 100),
    (630 - height) * (manifest.photoPositionY / 100),
    width,
    height,
  );
  context.restore();

  block(colors.pale, WORDS.x, WORDS.y, WORDS.width, WORDS.height);
  context.fillStyle = colors.dark;
  context.textBaseline = "alphabetic";
  const x = WORDS.x + WORDS.padding;
  let y = WORDS.y + WORDS.padding;
  if (showsOccasion(manifest)) {
    context.font = font(25, 750);
    y += 20;
    context.fillText(manifest.occasion, x, y, ROOM);
    y += 14;
  }

  // Each line of the title fills the block, as on the card.
  const lines = window.azulejo?.lines(manifest.title) ?? [manifest.title];
  const base = lines.length > 2 ? 64 : 84;
  for (const line of lines) {
    const width = (stretch: string) => {
      context.font = font(base, 880, stretch);
      return context.measureText(line).width;
    };
    const stretch = STRETCHES.find((option) => width(option) <= ROOM) ?? "ultra-condensed";
    const size = Math.min(base * 1.3, (base * ROOM) / width(stretch));
    context.font = font(size, 880, stretch);
    y += size * 0.86;
    context.fillText(line, x, y, ROOM);
    y += size * 0.06;
  }

  const floor = WORDS.y + WORDS.height - WORDS.padding;
  let bottom = floor;
  if (manifest.signature) {
    context.font = font(28, 800);
    context.fillText(manifest.signature, x, bottom, ROOM);
    bottom -= 40;
  }
  context.font = font(28, 500);
  const message = wrap(context, manifest.message, ROOM, Math.floor((bottom - y - 12) / 36));
  message.forEach((line, index) => {
    context.fillText(line, x, bottom - (message.length - 1 - index) * 36, ROOM);
  });

  if (!paid) {
    block(colors.dark, WORDS.x + 2 * TILE, 4 * TILE, 2 * TILE, TILE);
    context.fillStyle = colors.pale;
    context.font = font(38, 850);
    context.fillText("holocard ✦", WORDS.x + 2 * TILE + 18, 4.6 * TILE, 2 * TILE - 36);
  }
}

function wrap(context: CanvasRenderingContext2D, text: string, room: number, most: number): string[] {
  if (most < 1) return [];
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && context.measureText(longer).width > room) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  lines.push(line);
  if (lines.length <= most) return lines;
  return [...lines.slice(0, most - 1), `${lines[most - 1]!.replace(/[.,;:!?]$/, "")}…`];
}
