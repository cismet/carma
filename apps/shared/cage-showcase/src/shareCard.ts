import signetPaths from "./signet-paths.json";
import { locale, t } from "./i18n";

/**
 * The picture a visitor takes away from the calculator: their figures drawn
 * on a canvas in the page's look (survey crosses, signet, orange bars), so it
 * can be copied into a message or saved. The colours come from the page's CSS
 * tokens when the picture is drawn, so it follows the light or dark theme.
 */

export type ShareRow = {
  title: string;
  group?: string;
  /** figure on the right */
  value: string;
  /** value in the accent colour, e.g. "frei" */
  strong?: boolean;
  /** bar: already funded, added by this calculation, module total */
  bar?: { paid: number; mine: number; total: number };
};

export type ShareCard = {
  /** small line above the big figure */
  key: string;
  value: string;
  unit: string;
  /** line under the big figure */
  sub?: string;
  sections: { heading: string; rows: ShareRow[] }[];
  /** label for the dark part of the bars */
  mine?: string;
  totals: [string, string][];
};

type Palette = {
  center: string;
  edge: string;
  ink: string;
  soft: string;
  rule: string;
  orange: string;
  paid: string;
  link: string;
  cross: string;
  signetHi: string;
  signetLo: string;
};

/** the current theme's tokens from showcase.css, light values as fallback */
function palette(): Palette {
  const root = document.documentElement;
  const css = getComputedStyle(root);
  const v = (name: string, fallback: string) =>
    css.getPropertyValue(name).trim() || fallback;
  const light = root.dataset.theme === "light";
  return {
    center: v("--bg-center", "#f4f4f1"),
    edge: v("--bg-edge", "#e4e5e1"),
    ink: v("--ink", "#2f2f31"),
    soft: v("--ink-soft", "#5b5f63"),
    rule: v("--rule", "#d3d5d0"),
    orange: v("--orange", "#fa8f10"),
    paid: "rgba(250, 143, 16, 0.45)",
    link: v("--link", "#a35500"),
    cross: light ? "rgba(0, 0, 0, 0.08)" : "rgba(255, 255, 255, 0.06)",
    signetHi: v("--signet-hi", "#333333"),
    signetLo: v("--signet-lo", "#666666"),
  };
}

let C: Palette = palette();

const W = 1200;
const PAD = 72;
const SCALE = 2;
const CONTACT = "thorsten.hell@cismet.de";
const SIGNET_BOX = { x: 13.906, w: 458.371, h: 88.801 };

function fontStack() {
  const css = getComputedStyle(document.documentElement)
    .getPropertyValue("--font")
    .replace(/\s+/g, " ")
    .trim();
  return css || '"Avenir Next", system-ui, sans-serif';
}

type Ctx = CanvasRenderingContext2D;

function background(ctx: Ctx, h: number) {
  const g = ctx.createRadialGradient(W / 2, h / 2, 0, W / 2, h / 2, W * 0.75);
  g.addColorStop(0, C.center);
  g.addColorStop(1, C.edge);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, h);
  ctx.strokeStyle = C.cross;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = 0; y < h; y += 60) {
    for (let x = 0; x < W; x += 60) {
      ctx.moveTo(x + 26.5, y + 30.5);
      ctx.lineTo(x + 34.5, y + 30.5);
      ctx.moveTo(x + 30.5, y + 26.5);
      ctx.lineTo(x + 30.5, y + 34.5);
    }
  }
  ctx.stroke();
}

function signet(ctx: Ctx, x: number, y: number, height: number) {
  const s = height / SIGNET_BOX.h;
  ctx.save();
  ctx.translate(x - SIGNET_BOX.x * s, y);
  ctx.scale(s, s);
  for (const p of signetPaths as {
    d: string;
    fill: string;
    evenodd: boolean;
  }[]) {
    ctx.fillStyle =
      p.fill === "#333333"
        ? C.signetHi
        : p.fill === "#666666"
        ? C.signetLo
        : C.orange;
    if (p.fill === "#fa8f10") {
      ctx.shadowColor = "rgba(250, 143, 16, 0.45)";
      ctx.shadowBlur = 28 * s * SCALE;
    } else {
      ctx.shadowBlur = 0;
    }
    ctx.fill(new Path2D(p.d), p.evenodd ? "evenodd" : "nonzero");
  }
  ctx.restore();
  return SIGNET_BOX.w * s;
}

function bar(
  ctx: Ctx,
  y: number,
  b: NonNullable<ShareRow["bar"]>,
  height: number
) {
  const w = W - 2 * PAD;
  const part = (n: number) => (b.total > 0 ? (n / b.total) * w : 0);
  ctx.fillStyle = C.rule;
  ctx.fillRect(PAD, y, w, height);
  ctx.fillStyle = C.paid;
  ctx.fillRect(PAD, y, part(b.paid), height);
  ctx.fillStyle = C.orange;
  ctx.fillRect(PAD + part(b.paid), y, part(b.mine), height);
}

/** draws the card and returns its height; with draw off it only measures */
function layout(ctx: Ctx, card: ShareCard, draw: boolean) {
  const font = fontStack();
  const f = (weight: number, size: number) => `${weight} ${size}px ${font}`;
  const text = (
    s: string,
    x: number,
    y: number,
    font: string,
    color: string,
    align: CanvasTextAlign = "left"
  ) => {
    if (!draw) return;
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(s, x, y);
  };
  const rule = (y: number) => {
    if (!draw) return;
    ctx.fillStyle = C.rule;
    ctx.fillRect(PAD, y, W - 2 * PAD, 1);
  };
  const right = W - PAD;
  let y = PAD;

  // header: signet left, what this is right
  if (draw) signet(ctx, PAD, y, 40);
  text(t("cage-Rechner", "cage calculator"), right, y + 30, f(600, 22), C.soft, "right");
  y += 40 + 72;

  // the big figure
  text(card.key, PAD, y, f(400, 26), C.soft);
  y += 92;
  if (draw) {
    ctx.font = f(300, 96);
    const vw = ctx.measureText(card.value).width;
    text(card.value, PAD, y, f(300, 96), C.link);
    text(card.unit, PAD + vw + 18, y, f(400, 34), C.soft);
  }
  if (card.sub) {
    y += 50;
    text(card.sub, PAD, y, f(400, 26), C.soft);
  }
  y += 40;

  for (const section of card.sections) {
    if (section.rows.length === 0) continue;
    y += 36;
    text(section.heading, PAD, y, f(700, 22), C.ink);
    y += 16;
    for (const row of section.rows) {
      y += 46;
      text(row.title, PAD, y, f(400, 30), C.ink);
      if (row.group && draw) {
        ctx.font = f(400, 30);
        const tw = ctx.measureText(row.title).width;
        text(row.group, PAD + tw + 14, y, f(400, 22), C.soft);
      }
      text(
        row.value,
        right,
        y,
        row.strong ? f(700, 26) : f(400, 26),
        row.strong ? C.link : C.soft,
        "right"
      );
      if (row.bar) {
        y += 18;
        if (draw) bar(ctx, y, row.bar, 8);
        y += 8;
      }
      y += 14;
    }
    // legend under the rows that have bars
    if (section.rows.some((r) => r.bar)) {
      y += 30;
      if (draw) {
        let x = PAD;
        const item = (color: string, label: string) => {
          ctx.fillStyle = color;
          ctx.fillRect(x, y - 15, 16, 16);
          ctx.font = f(400, 22);
          text(label, x + 26, y, f(400, 22), C.soft);
          x += 26 + ctx.measureText(label).width + 36;
        };
        item(C.paid, t("bereits finanziert", "already funded"));
        if (card.mine) item(C.orange, card.mine);
        item(C.rule, t("offen", "open"));
      }
      y += 6;
    }
  }

  // totals
  y += 36;
  rule(y);
  card.totals.forEach(([k, v], i) => {
    const last = i === card.totals.length - 1;
    y += 46;
    text(k, PAD, y, f(last ? 700 : 400, 26), last ? C.ink : C.soft);
    text(v, right, y, f(last ? 700 : 400, 26), C.ink, "right");
  });

  // footer
  y += 44;
  rule(y);
  y += 44;
  const date = new Date().toLocaleDateString(locale);
  text(
    t(
      `Unverbindlich gerechnet am ${date}. Verbindlich wird erst ein Angebot oder ein Auftrag.`,
      `Calculated without obligation on ${date}. Only a quote or an order is binding.`
    ),
    PAD,
    y,
    f(400, 20),
    C.soft
  );
  y += 32;
  text(`${t("Kontakt", "Contact")}: ${CONTACT}`, PAD, y, f(400, 20), C.soft);
  return y + PAD - 12;
}

/** renders the card to a PNG */
export async function renderShareCard(card: ShareCard): Promise<Blob> {
  await document.fonts.ready;
  C = palette();
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 2d not available");
  const h = Math.ceil(layout(ctx, card, false));
  canvas.width = W * SCALE;
  canvas.height = h * SCALE;
  ctx.scale(SCALE, SCALE);
  background(ctx, h);
  layout(ctx, card, true);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("canvas export failed"));
      },
      "image/png"
    );
  });
}
