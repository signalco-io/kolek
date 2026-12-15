// Original, reproducible cover illustrations. Coordinates use a 1080 x 380 print.
import { readFile } from "node:fs/promises";
import sharp from "sharp";

let seed = 116;
function random() {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 4294967296;
}

const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join("");
const path = (d, color) => `<path d="${d}" fill="${color}"/>`;
const dot = (x, y, r, color) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
const line = (d, color, width = 2) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
const at = (x, y, s, inner) => `<g transform="translate(${x} ${y}) scale(${s})">${inner}</g>`;
const birds = (x, y, color) =>
  [
    [0, 0, 1.3],
    [44, -22, 0.75],
    [81, 6, 0.86],
  ]
    .map(([dx, dy, s]) => at(x + dx, y + dy, s, line("M-12 -4Q-4 -5 0 2Q5 -5 12 -5", color, 2.4)))
    .join("");
const ridge = (color, height, noise = 3) =>
  path(
    "M-4 390" +
      repeat(274, (i) => {
        const x = i * 4 - 4;
        return `L${x} ${height(x) + (random() - 0.5) * noise}`;
      }) +
      "V390Z",
    color,
  );

function pine(x, y, h, color) {
  const foliage = repeat(8, (i) => {
    const w = 2.8 + 1.75 * i;
    const a = -100 + i * 9;
    return `M0 ${a} l${w} 21 -${w} -4 -${w} 4Z`;
  });
  return at(x, y, h / 100, path(`M-1.4 0V-97H1.4V0Z${foliage}`, color));
}
function forest(color, h, scale) {
  return (
    ridge(color, h) +
    repeat(140, (i) => {
      const x = i * 8 + random() * 9;
      return pine(x, h(x) + 5, (25 + random() * 66) * scale, color);
    })
  );
}
function sea(color, h, glint, x) {
  return (
    path(`M0 ${h}H1080V380H0Z`, color) +
    repeat(130, () => {
      const y = h + 4 + random() * (380 - h);
      const xx = random() * 1080;
      return line(`M${xx} ${y}h${random() * 70 + 3}`, glint, random() * 2 + 0.7);
    }) +
    repeat(54, (i) =>
      line(
        `M${x + (random() - 0.5) * (i * 3 + 48) - 20} ${h + i * 2}h${random() * 42 + 3}`,
        "#fff4d5",
        2,
      ),
    )
  );
}
function tower(x, y, s, c) {
  return at(
    x,
    y,
    s,
    path("M-8 0L-2 -155H2L7 0Z", c) +
      dot(0, -153, 6, c) +
      repeat(
        3,
        (i) =>
          `<g transform="translate(0 -153) rotate(${i * 120 + 15})">${path("M0 0L-5 -36L0 -106L2 -38Z", c)}</g>`,
      ),
  );
}
const covers = [
  [
    "forest",
    "#b8d2ba",
    "#ffe9b8",
    dot(708, 126, 69, "#fff8cd") +
      ridge("#92b6a2", (x) => 173 + 32 * Math.sin(0.012 * x) + 21 * Math.sin(0.024 * x), 7) +
      ridge(
        "#65978a",
        (x) => 168 + x * 0.1 + 35 * Math.cos(x * 0.011) + 12 * Math.cos(x * 0.022),
        5,
      ) +
      forest(
        "#41796c",
        (x) => 238 + 52 * Math.sin(x * 0.006 - 2.2) + 25 * Math.sin(0.013 * x),
        0.44,
      ) +
      forest("#23594e", (x) => 340 - 0.00042 * (x - 458) ** 2 + 15 * Math.cos(x * 0.012), 0.83) +
      forest("#113f39", (x) => 395 - 0.00065 * (x - 560) ** 2, 1.22) +
      pine(72, 311, 245, "#123e39") +
      pine(1025, 304, 226, "#113f39") +
      birds(430, 83, "#265b4e"),
  ],
  [
    "mesa",
    "#f79468",
    "#ffedb9",
    dot(306, 157, 92, "#fff2bb") +
      ridge("#ee9762", (x) => 228 + 19 * Math.sin(x * 0.014) + 11 * Math.cos(x * 0.03)) +
      path(
        "M0 226L81 208 97 151 159 150 178 215 435 236 560 213 589 168 609 161 612 124 677 124 686 148 739 151 752 199 846 221 1080 190V380H0Z",
        "#dc7546",
      ) +
      ridge("#cc5731", (x) => 257 + 22 * Math.sin(x * 0.011)) +
      path(
        "M520 330L713 242 748 191 776 185 792 94 807 90 811 76 898 75 914 89 923 138 958 139 969 180 1060 230 1080 241V380H520Z",
        "#ad4227",
      ) +
      path(
        "M738 255L775 184 793 94 806 90 812 76 847 76 839 96 828 96 823 166 810 200Z",
        "#f08044",
      ) +
      path("M850 106L856 86 858 159 846 206Z M880 117L886 108 898 195 879 164Z", "#d75e2d") +
      ridge("#9d3823", (x) => 288 - 0.00055 * (x - 592) ** 2 + 11 * Math.cos(x * 0.015)) +
      path(
        "M135 380Q257 322 497 319T603 286Q545 280 629 261Q575 282 635 282Q843 324 517 339Q391 347 340 380Z",
        "#ffac63",
      ) +
      ridge("#682827", (x) => 403 - 0.0007 * (x - 515) ** 2 + 15 * Math.sin(0.017 * x)) +
      birds(485, 96, "#7c3d2c"),
  ],
  [
    "coast",
    "#78b7df",
    "#ffefd2",
    dot(805, 113, 55, "#fffadc") +
      ridge("#77a8bd", (x) => 250 + 36 * Math.sin(x * 0.008) + 8 * Math.sin(0.02 * x)) +
      sea("#387da0", 251, "#83c1cd", 805) +
      path("M0 125L65 148 169 183 211 187 239 223 335 248 361 271 437 281 504 317H0Z", "#345f73") +
      path("M650 337L702 291 779 272 818 224 937 205 1000 184 1080 179V380H633Z", "#23475e") +
      path(
        "M690 303L775 266 805 218 990 181 1080 164V212L897 224 872 239 815 246 775 286Z",
        "#5c827c",
      ) +
      at(
        879,
        213,
        1.1,
        path("M-22 0L-10 -98H10L22 0Z", "#fff8e4") +
          path("M4 -98H10L22 0H7Z", "#d7c1af") +
          path("M-13 -76H13L16 -54H-16Z M-17 -32H17L20 -12H-20Z", "#de593d") +
          path(
            "M-19 -95H19V-101H-19Z M-12 -102V-122H12V-102Z M-19 -122L0 -136 19 -122Z",
            "#1c435e",
          ) +
          dot(0, -111, 6, "#ffdf95"),
      ) +
      path("M0 240L90 236 168 265 227 277 260 316 406 339 472 380H0Z", "#163950") +
      birds(388, 106, "#204866"),
  ],
  [
    "orbit",
    "#9994cf",
    "#ffdcd2",
    dot(320, 125, 70, "#fff1d7") +
      repeat(44, () => dot(random() * 1080, random() * 145, random() * 2, "#fff")) +
      ridge("#a691bf", (x) => 204 + 24 * Math.sin(x * 0.016) + 19 * Math.sin(0.007 * x)) +
      ridge("#8174aa", (x) => 239 + 43 * Math.sin(x * 0.007) + 12 * Math.sin(0.017 * x)) +
      ridge("#574d87", (x) => 293 - 81 * Math.sin(x * 0.006 + 2)) +
      at(
        715,
        234,
        1.26,
        path("M-62 0V-36H62V0Z", "#393863") +
          path("M-57 -40 A57 57 0 0 1 57 -40Z", "#f5ded9") +
          path("M-15 -95Q19 -88 18 -40H57Q55 -91 -15 -95Z", "#9685b5") +
          path(
            "M-31 -88L-75 -121L-87 -103L-42 -68Z M-25 -92Q-56 -81 -55 -40H-26Q-26 -80 -5 -96Z",
            "#393863",
          ) +
          repeat(5, (i) => path(`M${i * 22 - 49} -23h9v12h-9Z`, "#ffbc88")),
      ) +
      ridge("#2e2c56", (x) => 331 + 126 * Math.cos(x * 0.0044) + 11 * Math.sin(x * 0.016)) +
      forest("#252344", (x) => 396 - 0.0007 * (x - 576) ** 2, 0.66),
  ],
  [
    "fields",
    "#e8bb67",
    "#fff0c1",
    dot(780, 127, 82, "#fff6da") +
      ridge("#d89d4e", (x) => 220 + 34 * Math.cos(x * 0.009)) +
      ridge("#b77528", (x) => 250 + 39 * Math.sin(x * 0.008)) +
      tower(590, 263, 0.93, "#6e4827") +
      tower(789, 240, 0.55, "#77532c") +
      tower(433, 257, 0.41, "#765029") +
      path("M0 155Q280 165 560 296Q868 209 1080 172V380H0Z", "#e8aa3b") +
      path("M0 315Q240 255 576 309Q905 216 1080 262V380H0Z", "#ab631f") +
      repeat(10, (i) =>
        path(
          `M${250 + i * 108} 380Q${350 + i * 47} 312 590 298Q${370 + i * 49} 322 ${310 + i * 108} 380Z`,
          "#ffcb57",
        ),
      ) +
      ridge("#694127", (x) => 413 - 0.00048 * (x - 563) ** 2 + 13 * Math.cos(x * 0.011)) +
      birds(200, 88, "#775329"),
  ],
  [
    "tide",
    "#6cbdc3",
    "#ffefcd",
    dot(336, 135, 72, "#fff4ce") +
      ridge("#72adaa", (x) => 210 + 36 * Math.sin(x * 0.009) + 17 * Math.sin(0.021 * x)) +
      ridge("#448e91", (x) => 190 + 0.13 * x + 29 * Math.sin(x * 0.01)) +
      sea("#268692", 237, "#85c9bf", 336) +
      path("M0 204L139 249 214 303 340 326H0Z M698 272L878 209 966 145 1080 124V289Z", "#146069") +
      at(
        601,
        311,
        1.22,
        path("M-39 -7H49L34 4H-27Z M0 -10V-133H3V-10Z", "#154353") +
          path("M-6 -117L-50 -19H-6Z M9 -108L55 -19H9Z", "#fff4da"),
      ) +
      ridge("#0b414d", (x) => 425 - 0.00065 * (x - 487) ** 2 + 10 * Math.sin(x * 0.021)) +
      birds(755, 91, "#18525d"),
  ],
];

for (const [id, sky, horizon, land] of covers) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="380">
 <linearGradient id="sky" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset=".68" stop-color="${horizon}"/></linearGradient>
 <path fill="url(#sky)" d="M0 0H1080V380H0Z"/>${land}</svg>`;
  const { data, info } = await sharp(Buffer.from(svg))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 3) {
    const grain = (random() + random() - 1) * 21;
    for (let j = 0; j < 3; j++) data[i + j] = Math.min(255, Math.max(0, data[i + j] + grain));
  }
  await sharp(data, { raw: info }).webp({ quality: 86 }).toFile(`public/covers/${id}.webp`);
  for (const width of [480, 768]) {
    await sharp(data, { raw: info })
      .resize(width)
      .webp({ quality: 80 })
      .toFile(`public/covers/${id}-${width}.webp`);
  }
}
const mark = await readFile("public/brand/mark.svg");
await sharp(mark).resize(512).png().toFile("public/brand/mark.png");
await sharp(mark)
  .resize(180)
  .extend({ top: 22, bottom: 22, left: 22, right: 22, background: "#ffffff" })
  .png()
  .toFile("public/brand/touch.png");
