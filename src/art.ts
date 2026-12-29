const svg = (body: string, v = "0 0 24 24", attr = "") =>
  '<svg aria-hidden="true" viewBox="' + v + '" ' + attr + ">" + body + "</svg>";
const line = (d: string, w = 2) =>
  svg(
    '<path d="' +
      d +
      '" stroke="currentColor" fill="none" stroke-width="' +
      w +
      '" stroke-linecap="round" stroke-linejoin="round"/>',
  );
export const arrow = line("M3 12h17m-7-7 7 7-7 7"),
  check = line("M5 12l5 5 9-10", 3);
export const logo = `<span class="brand" role="img" aria-label="SongVoy"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">
  <path fill-rule="evenodd" d="M75 5a20 20 0 1 1-19.8 23H36c-4 0-5 5-1 6l37 12c28 9 23 49-6 49H25a20 20 0 1 1 19.8-23H64c4 0 5-5 1-6L28 54C0 45 5 5 34 5ZM75 17a8 8 0 1 0 0 16 8 8 0 1 0 0-16ZM25 67a8 8 0 1 0 0 16 8 8 0 1 0 0-16Z"/>
</svg><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 269 56" fill="currentColor" aria-hidden="true" fill-rule="evenodd">
  <path d="M32 13H21c0-3-2-4-5-4s-5 1-5 3c0 6 22 1 22 15 0 8-7 12-17 12C6 39 0 34 0 26h11c0 3 2 5 6 5 3 0 5-1 5-3 0-6-22-1-22-15C0 5 7 1 16 1S32 5 32 13Z"/>
  <path d="M53 1a19 19 0 1 0 0 38 19 19 0 1 0 0-38Zm0 10a8 9 0 1 0 0 18 8 9 0 1 0 0-18Z"/>
  <path d="M74 2h11v5q4-6 12-6c8 0 13 5 13 15v22H99V18q0-7-6-7-8 0-8 9v18H74Z"/>
  <path d="M140 2h11v34c0 13-9 19-20 19-10 0-18-5-19-14h11c1 3 4 5 8 5 6 0 9-3 9-9v-5q-4 6-12 6c-9 0-16-8-16-18 0-11 7-19 17-19 5 0 9 2 11 6Zm-9 9a8.6 8.8 0 1 0 0 17.6 8.6 8.8 0 1 0 0-17.6Z"/>
  <path d="M151 2h12l8 24 8-24h12l-14 36h-12Z"/>
  <path d="M208 1a19 19 0 1 0 0 38 19 19 0 1 0 0-38Zm0 10a8 9 0 1 0 0 18 8 9 0 1 0 0-18Z"/>
  <path d="M225 2h12l9 23 9-23h13l-17 40c-4 10-10 13-18 13h-5V45h4q6 0 8-7Z"/>
</svg></span>`;
export const heart = svg(
  '<path d="M12 21 3 12C-3 5 6-2 12 5 18-2 27 5 21 12Z" fill="currentColor"/>',
);
export const route = (spotify: boolean) =>
  '<div class="route">' +
  (spotify
    ? svg(
        '<circle r="11.8" cx="12" cy="12" fill="#1cd565"/><path d="M4.6 9Q13 6 19.3 10M5.5 12.6Q12 10.1 18 13.6M6.5 16Q12 14.2 16.7 16.8" stroke="#092518" stroke-width="1.85" stroke-linecap="round" fill="none"/>',
      ) + "Spotify"
    : "Playlists") +
  '<span class="arr">' +
  arrow +
  "</span>" +
  svg(
    '<circle r="11.8" cx="12" cy="12" fill="#ff2639"/><circle r="7.5" cx="12" cy="12" stroke="white" fill="none"/><path d="M10 8v8l6-4Z" fill="#fff"/>',
  ) +
  "YouTube Music</div>";
export const tiles = svg(
  [2, 13]
    .flatMap((x) =>
      [2, 13].map(
        (y) =>
          '<rect x="' +
          x +
          '" y="' +
          y +
          '" width="8.5" height="8.5" rx="1.7" fill="currentColor"/>',
      ),
    )
    .join(""),
);
export const rows = line(
  "M3 5.5h1M3 12h1m-1 6.5h1M9 5.5h12M9 12h12M9 18.5h12",
  2.4,
);
const times = (n: number, f: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => f(i)).join("");
const art = [
  '<rect width="200" height="200" fill="#ff8961"/>' +
    times(
      30,
      (i) =>
        '<rect y="' +
        i * 4 +
        '" width="200" height="4.3" fill="#ef3e68" opacity="' +
        (1 - i / 30) * 0.66 +
        '"/>',
    ) +
    '<circle cx="126" cy="93" r="44" fill="#ffe397"/><path fill="#ba4e64" d="M0 94 32 69 67 86 82 80 114 99 143 106 174 97 200 88V130H0"/><path fill="#76405c" d="M0 113 62 81 110 112 176 114 200 108V130H0"/><path fill="#504574" d="M0 118H200V200H0Z"/>' +
    times(
      24,
      (i) =>
        '<path d="M' +
        (100 + 12 * Math.sin(i * 3)) +
        " " +
        (118 + i * 2.7) +
        "h" +
        (37 + 26 * Math.sin(i * 4)) +
        '" stroke="#ffae83" stroke-width="1.25"/>',
    ) +
    '<path d="M0 92Q35 89 61 118L88 128 63 130 96 138 48 164 152 188 200 191V200H0Z" fill="#16293a"/><path d="M0 145Q66 140 76 157T202 176V202H0Z" fill="#122033"/><path fill="#142339" d="M40 143q3-52 15-93h3q-10 48-10 93Z M55 54Q19 37 4 66Q30 49 55 56Q21 60 22 88Q40 61 55 56Q45 74 59 91Q52 72 59 56Q83 65 88 82Q88 57 59 53Q79 43 104 54Q80 29 58 51Q68 25 86 22Q57 20 55 50Q48 25 28 24Q45 37 55 54Z"/><g stroke="#642f48" stroke-width="1.5" fill="none"><path d="M129 55q6-3 10 2 3-6 10-6M156 39q5-2 7 2 4-5 9-5"/></g>',
  '<rect width="200" height="200" fill="#f3b84c"/><path fill="#ff682c" d="M0 0h105v200H0Z"/><circle cx="108" cy="100" r="86" fill="#1e1b21"/>' +
    times(
      14,
      (i) =>
        '<circle cx="108" cy="100" r="' +
        (30 + i * 4) +
        '" fill="none" stroke="#766150" opacity=".53"/>',
    ) +
    '<circle cx="108" cy="100" r="28" fill="#faebc5"/><circle cx="108" cy="100" r="5" fill="#2b2223"/><g fill="#ff6c26"><path d="M0 0h80v200H0z"/></g>' +
    times(
      11,
      (i) =>
        '<path d="M-1 ' +
        (172 - i * 12) +
        " Q" +
        (96 - i * 6) +
        " " +
        (94 - i * 9) +
        ' 71 -5" fill="none" stroke="#ffdf97" stroke-width="4"/>',
    ) +
    '<path d="M22 179h37" stroke="#321c1a" stroke-width="6"/>',
  '<rect width="200" height="200" fill="#2a3ec7"/><path fill="#111740" d="M0 77Q118 165 176 4L200 0V200H0Z"/><circle cx="63" cy="67" r="41" fill="#94c2ff"/><path d="M33 176C26 139 138 171 128 112C120 75 78 87 100 35M47 196C70 161 160 185 157 117C155 59 101 81 129 16" stroke="#ffb747" fill="none" stroke-width="6"/><path d="m60 98 18 76 24-19-24-58c33-20-4-78-42-78 35 71-15 80 24 79" fill="#151a42"/>' +
    times(
      7,
      (i) =>
        '<circle cx="' +
        (65 + i * 3) +
        '" cy="' +
        (93 + i * 9) +
        '" r="2.7" fill="#ffd879"/>',
    ) +
    '<path d="m160 37 4 14 14 4-14 3-4 14-4-14-14-3 14-4Z" fill="white"/>',
  '<rect width="200" height="200" fill="#91b88b"/><circle cx="147" cy="47" r="66" fill="#f8dfa1"/><path fill="#649786" d="M0 68Q78 119 200 59V200H0Z"/><path fill="#206856" d="M0 154Q35 85 105 122T207 100V201H0Z"/><path d="M90 208Q49 119 68 56" stroke="#123e31" fill="none" stroke-width="4"/>' +
    times(
      7,
      (i) =>
        '<ellipse cx="' +
        (i % 2 ? 40 : 90) +
        '" cy="' +
        (47 + i * 17) +
        '" rx="33" ry="12" transform="rotate(' +
        (i % 2 ? 36 : -42) +
        " " +
        (i % 2 ? 40 : 90) +
        " " +
        (47 + i * 17) +
        ')" fill="#123e31"/>',
    ) +
    '<ellipse cx="145" cy="157" rx="50" ry="8" fill="#164b40"/><path d="M123 127h42q-3 30-21 30t-21-30" fill="#ffeed2"/><circle cx="167" cy="138" r="8" fill="none" stroke="#ffeed2" stroke-width="4"/><path d="M137 119q5-5 0-11t0-12m12 18q6-5 1-10t0-13" stroke="#fff4e6" fill="none" stroke-width="2"/>',
];

// Exports do not include artwork. Draw local sleeves without fetching a cover
// or transmitting playlist names. Reuse the same plates across large libraries.
export const plates = svg(
  '<defs><filter id="paper"><feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="3"/></filter>' +
    art
      .map((drawing, i) => '<g id="plate-' + i + '">' + drawing + "</g>")
      .join("") +
    '<rect id="grain" width="200" height="200" filter="url(#paper)" opacity=".2"/></defs>',
  "0 0 200 200",
  'width="0" height="0" class="plates"',
);

export const sleeve = (index: number, title = "") => {
  const plate = index % art.length;
  const [a, b, ...rest] = title.trim().split(/\s+/);
  let stamp = "";
  if (a && b && !rest.length && a.length <= 8 && b.length <= 8) {
    const top = esc(a),
      bottom = esc(b);
    stamp = [
      `<g transform="translate(88 72) rotate(-6)" fill="#872947" font-family="Georgia,serif" font-size="26" font-style="italic" font-weight="800" letter-spacing="-1.7"><text>${top}</text><text x="12" y="23">${bottom}</text></g>`,
      `<g transform="translate(15 169) rotate(-90)" fill="#131112" font-family="Arial,sans-serif" font-size="26" letter-spacing="-1.8" font-weight="900"><rect x="-7" y="-10" width="157" height="32" fill="#ffcc58"/><text y="15" textLength="141" lengthAdjust="spacingAndGlyphs">${top.toLowerCase()} ${bottom.toLowerCase()}</text></g>`,
      `<g fill="white" font-family="Arial,sans-serif" font-weight="900" font-size="21" letter-spacing="-1"><text x="15" y="140">${top.toUpperCase()}</text><text x="14" y="165" font-size="26">${bottom.toUpperCase()}</text></g>`,
      `<g fill="#fff2c4" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-size="21" font-weight="600" letter-spacing="-.8"><text x="59" y="137">${top}</text><text x="59" y="157">${bottom}</text></g>`,
    ][plate];
  }
  return svg(
    `<use href="#plate-${plate}"/>${stamp}<use href="#grain"/>`,
    "0 0 200 200",
    'class="cover" preserveAspectRatio="xMidYMid slice"',
  );
};

export const esc = (x: string) =>
  x
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
