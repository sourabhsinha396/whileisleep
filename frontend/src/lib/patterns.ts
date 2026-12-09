/**
 * The patterns a widget's header can have, drawn for whileisleep. Each is one tile of an SVG
 * that repeats, in the header's text colour at two strengths, so it suits every widget colour.
 *
 * Inline SVG rather than CSS images: a customer's site may forbid data: images.
 */

interface Tile {
  width: number;
  height: number;
  art: string;
}

// Strong and weak.
const A = 'opacity=".17"';
const B = 'opacity=".09"';

const round = (n: number) => Math.round(n * 100) / 100;
const at = (x: number, y: number, art: string, turn = 0, scale = 1) =>
  `<g transform="translate(${x} ${y})${turn ? ` rotate(${turn})` : ""}${scale === 1 ? "" : ` scale(${scale})`}">${art}</g>`;
const dot = (x: number, y: number, r: number, look: string) => `<circle cx="${x}" cy="${y}" r="${r}" ${look}/>`;
const ring = (x: number, y: number, r: number, width: number, look: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="currentColor" stroke-width="${width}" ${look}/>`;
const path = (d: string, look: string) => `<path d="${d}" ${look}/>`;
const line = (d: string, width: number, look: string) =>
  `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${look}/>`;

const leaf = (look: string) => path("M0-13C9-6 9 6 0 13-9 6-9-6 0-13Z", look) + line("M0-7V17", 1.5, look);

/** The corners of a hexagon standing on a point, from the top, clockwise. */
function corners(x: number, y: number, r: number): [number, number][] {
  return [0, 1, 2, 3, 4, 5].map((i) => {
    const angle = (Math.PI / 3) * i - Math.PI / 2;
    return [round(x + r * Math.cos(angle)), round(y + r * Math.sin(angle))];
  });
}

const shape = (points: [number, number][]) => `M${points.map(([x, y]) => `${x} ${y}`).join("L")}Z`;

/** A cube seen from a corner: a hexagon cut into a lit top and two sides in shade. */
function cube(x: number, y: number, r: number): string {
  const [top, upRight, downRight, bottom, downLeft, upLeft] = corners(x, y, r);
  const middle: [number, number] = [x, y];
  return (
    path(shape([middle, upLeft, top, upRight]), 'opacity=".16"') +
    path(shape([middle, upLeft, downLeft, bottom]), 'opacity=".08"') +
    path(shape([middle, upRight, downRight, bottom]), 'opacity=".02"')
  );
}

const HEX = { width: 34.64, height: 60 };
const SIDE = 34;
const ROW = round(SIDE * 0.866);

/** One row of triangles, pointing up and down in turn, each with its own strength. Those that
 * cross the tile's right edge are drawn again at its left, so the tile repeats without a seam. */
function mosaic(row: number, shift: number, strengths: number[]): string[] {
  const top = round(row * ROW);
  const bottom = round(top + ROW);
  const width = SIDE * 3;
  return strengths.flatMap((strength, i) => {
    const x = shift + (i * SIDE) / 2;
    const [from, to] = i % 2 ? [top, bottom] : [bottom, top];
    const draw = (left: number) => path(`M${left} ${from}H${left + SIDE}L${left + SIDE / 2} ${to}Z`, `opacity="${strength}"`);
    return x + SIDE > width ? [draw(x), draw(x - width)] : [draw(x)];
  });
}

const strength = (n: number) => `opacity="${round(n)}"`;
const block = (x: number, y: number, w: number, h: number, look: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2.5" ${look}/>`;

/** Dots on a grid that grow and shrink in soft waves, like print halftone. */
function halftone(size: number, step: number): string {
  const dots: string[] = [];
  for (let x = step / 2; x < size; x += step) {
    for (let y = step / 2; y < size; y += step) {
      const swell = (Math.sin((x / size) * 2 * Math.PI) + Math.cos((y / size) * 2 * Math.PI) + 2) / 4;
      dots.push(dot(x, y, round(1 + 3 * swell), strength(0.07 + 0.11 * swell)));
    }
  }
  return dots.join("");
}

/** Bands at 45 degrees, each with its own strength. Each is drawn twice, a tile apart, so it
 * fills the corner it crosses. */
function stripes(size: number, strengths: number[]): string {
  const width = size / strengths.length;
  return strengths
    .flatMap((n, i) =>
      [0, size].map((shift) => {
        const a = round(i * width + shift);
        const b = round(a + width);
        return path(`M${a} 0H${b}L${b - size} ${size}H${a - size}Z`, strength(n));
      }),
    )
    .join("");
}

/** The water between one wave line and the next, `depth` below it. */
function swell(top: number, depth: number, n: number): string {
  const bottom = top + depth;
  return path(`M0 ${top}Q30 ${top - 8} 60 ${top}T120 ${top}V${bottom}Q90 ${bottom + 8} 60 ${bottom}T0 ${bottom}Z`, strength(n));
}

/** Hexagons, each with its own strength, with a thin gap between them. The tile is two cells
 * wide and two rows high, so eight hexagons differ before it repeats. */
function honeycomb(strengths: number[]): string {
  const { width: w, height: h } = HEX;
  const cells: [number, number, number][] = [];
  for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) cells.push([i * w, j * h, strengths[(i % 2) + 2 * (j % 2)]]);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) cells.push([(i + 0.5) * w, (j + 0.5) * h, strengths[4 + i + 2 * j]]);
  return cells.map(([x, y, n]) => path(shape(corners(x, y, 18.6)), strength(n))).join("");
}

const TILES = {
  triangles: {
    width: SIDE * 3,
    height: ROW * 2,
    art: [...mosaic(0, 0, [0.17, 0.05, 0.1, 0.13, 0.03, 0.08]), ...mosaic(1, SIDE / 2, [0.04, 0.12, 0.17, 0.02, 0.09, 0.06])].join(""),
  },
  leaves: {
    width: 76,
    height: 72,
    art: at(18, 18, leaf(A), 38) + at(56, 14, leaf(B), -48, 0.85) + at(56, 52, leaf(A), 128, 0.95) + at(18, 54, leaf(B), -118, 0.85) + dot(38, 34, 2.2, A) + dot(38, 4, 1.8, B) + dot(72, 34, 1.8, B),
  },
  dots: {
    width: 60,
    height: 60,
    art: halftone(60, 12),
  },
  grid: {
    width: 88,
    height: 88,
    art: [0.16, 0.04, 0.1, 0.02, 0.07, 0.13, 0.03, 0.11, 0.02, 0.09, 0.15, 0.05, 0.12, 0.03, 0.06, 0.14]
      .map((n, k) => block((k % 4) * 22 + 1.5, Math.floor(k / 4) * 22 + 1.5, 19, 19, strength(n)))
      .join(""),
  },
  lines: {
    width: 64,
    height: 64,
    art: stripes(64, [0.15, 0.03, 0.08, 0.01, 0.12, 0.05, 0.1, 0.02]),
  },
  waves: {
    width: 120,
    height: 48,
    art:
      [[-12, 0.03], [0, 0.15], [12, 0.07], [24, 0.11], [36, 0.03]].map(([top, n]) => swell(top, 12, n)).join("") +
      line("M0 0Q30-8 60 0T120 0M0 48Q30 40 60 48T120 48", 1.2, A),
  },
  honeycomb: {
    width: HEX.width * 2,
    height: HEX.height * 2,
    art: honeycomb([0.15, 0.05, 0.03, 0.11, 0.08, 0.13, 0.02, 0.06]),
  },
  arcs: {
    width: 40,
    height: 40,
    art: [[0, 0], [40, 0], [0, 40], [40, 40], [20, 20]].map(([x, y]) => ring(x, y, 20, 1.2, A)).join(""),
  },
  cubes: {
    ...HEX,
    art: [[0, 0], [HEX.width, 0], [0, HEX.height], [HEX.width, HEX.height], [HEX.width / 2, HEX.height / 2]].map(([x, y]) => cube(x, y, 20)).join(""),
  },
  circuit: {
    width: 96,
    height: 88,
    art:
      block(34, 56, 16, 14, strength(0.13)) + block(4, 39, 14, 14, strength(0.08)) + block(60, 62, 10, 10, strength(0.1)) +
      line("M0 22H30L42 34V56", 2, A) + line("M96 22H70", 2, A) + ring(66, 22, 4, 2, A) +
      line("M72 88V58L84 46H96M0 46H12", 2, B) + line("M72 0V6", 2, B) + ring(72, 10, 4, 2, B) +
      line("M18 88V72M18 0V8", 2, B) + ring(18, 68, 4, 2, B) + dot(18, 11, 3.5, B) + line("M46 10H54", 2, B) + dot(43, 10, 3, A) + line("M56 88V76L60 72", 2, A) + line("M56 0V4", 2, A),
  },
} satisfies Record<string, Tile>;

export type PatternName = keyof typeof TILES;

export const PATTERNS = Object.keys(TILES) as PatternName[];

export function isPattern(name: string | undefined): name is PatternName {
  return !!name && Object.prototype.hasOwnProperty.call(TILES, name);
}

/** SVG markup that fills its box with the pattern. `id` must be the only one of its kind on the
 * page; `scale` makes the tile smaller, for a swatch. */
export function patternSvg(name: PatternName, id: string, scale = 1): string {
  const { width, height, art } = TILES[name];
  return (
    `<svg class="pattern" aria-hidden="true" width="100%" height="100%"><defs>` +
    `<pattern id="${id}" width="${width}" height="${round(height)}" patternUnits="userSpaceOnUse" patternTransform="scale(${scale})" fill="currentColor">${art}</pattern>` +
    `</defs><rect width="100%" height="100%" fill="url(#${id})"/></svg>`
  );
}
