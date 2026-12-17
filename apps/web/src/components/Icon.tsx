import { Fragment, type ReactNode } from "react";

/**
 * SF-Symbols-like stroke icon set (24×24 grid, 1.8 stroke, round caps).
 * Sizing is done via width/height, never font-size, so swapping an emoji
 * for an icon cannot shift layout.
 */
const PATHS = {
  home: <path d="M3 10.5 12 3l9 7.5M5 9.7V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.7" />,
  search: (<><circle cx="11" cy="11" r="7" /><path d="m16.6 16.6 4.4 4.4" /></>),
  cart: (<><path d="M3 4h2l2.4 12.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20.5 8H6" /><circle cx="9.7" cy="20.3" r="1.4" /><circle cx="16.8" cy="20.3" r="1.4" /></>),
  bids: (<><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9Z" /><circle cx="7.5" cy="7.5" r="1.4" /></>),
  orders: (<><path d="m21 8-9-5-9 5v8l9 5 9-5V8Z" /><path d="m3 8 9 5 9-5M12 13v8" /></>),
  user: (<><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" /></>),
  receipt: (<><path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21V3Z" /><path d="M9 8h6M9 12h6" /></>),
  scooter: (<><circle cx="5.5" cy="17" r="2" /><circle cx="18.5" cy="17" r="2" /><path d="M7.5 17h6.2l3-8h2.3M10 6h3.6l1.6 5.5M5.5 15 8 9h4" /></>),
  chart: (<><path d="M3 20h18" /><path d="M6 20v-6M11 20V8M16 20v-9M21 20V5" /></>),
  back: <path d="m15 5-7 7 7 7" />,
  chevronRight: <path d="m9 5 7 7-7 7" />,
  star: <path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8L12 3Z" />,
  pin: (<><path d="M12 21s-7-5.3-7-11a7 7 0 0 1 14 0c0 5.7-7 11-7 11Z" /><circle cx="12" cy="10" r="2.5" /></>),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="m4 12.5 5 5L20 6.5" />,
  lock: (<><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>),
  bell: (<><path d="M18 9a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7" /><path d="M10.3 20a1.8 1.8 0 0 0 3.4 0" /></>),
  wallet: (<><path d="M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2" /><rect x="3" y="7" width="18" height="13" rx="2.5" /><circle cx="16.5" cy="13.5" r="1.2" /></>),
  chat: <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-3-.4-4.2-1.1L3 20l1.1-5.3A8.5 8.5 0 1 1 21 11.5Z" />,
  camera: (<><rect x="3" y="7" width="18" height="13" rx="2.5" /><circle cx="12" cy="13.5" r="3.5" /><path d="m8.5 7 1.4-3h4.2L15.5 7" /></>),
  mic: (<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>),
  play: <path d="M8 5.5v13l11-6.5-11-6.5Z" />,
  pause: <path d="M8.5 5v14M15.5 5v14" />,
  refresh: <path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v4h-4" />,
  trash: (<><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6.5 7l.9 12.1a1 1 0 0 0 1 .9h7.2a1 1 0 0 0 1-.9L17.5 7" /><path d="M10 11v6M14 11v6" /></>),
  pencil: <path d="m4 20 1-4L16.5 4.5a2.12 2.12 0 0 1 3 3L8 19l-4 1Z" />,
  eye: (<><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></>),
  eyeOff: (<><path d="M2 12s3.5-7 10-7c1.8 0 3.4.6 4.8 1.5M22 12s-3.5 7-10 7c-1.8 0-3.4-.6-4.8-1.5" /><path d="m4 4 16 16" /></>),
  logout: (<><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5M21 12H9" /></>),
  sun: (<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>),
  moon: <path d="M20 13.5A8 8 0 1 1 10.5 4a6.5 6.5 0 0 0 9.5 9.5Z" />,
  shield: (<><path d="m12 3 8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z" /><path d="m9 12 2 2 4-4" /></>),
  headset: (<><path d="M4 13a8 8 0 0 1 16 0" /><path d="M4 13h3v5H5.5A1.5 1.5 0 0 1 4 16.5V13ZM20 13h-3v5h1.5A1.5 1.5 0 0 0 20 16.5V13Z" /><path d="M17 18v.5a3 3 0 0 1-3 3h-2" /></>),
  card: (<><rect x="2.5" y="5" width="19" height="14" rx="2.5" /><path d="M2.5 10h19M6 15h4" /></>),
  clock: (<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>),
  bolt: <path d="M13 2 4.5 13.5H11l-1 8.5L18.5 10H12l1-8Z" />,
  store: (<><path d="M4 9.5 5.6 4h12.8L20 9.5" /><path d="M4 9.5a2.65 2.65 0 0 0 5.3 0 2.65 2.65 0 0 0 5.4 0 2.65 2.65 0 0 0 5.3 0" /><path d="M5.2 12.6V20h13.6v-7.4M9.6 20v-5.2h4.8V20" /></>),
  alert: (<><path d="M12 4 2.5 20h19L12 4Z" /><path d="M12 10v4.2M12 17.4v.2" /></>),
  checkCircle: (<><circle cx="12" cy="12" r="8.5" /><path d="m8 12.4 2.7 2.7L16 9.6" /></>),
  idCard: (<><rect x="2.5" y="5" width="19" height="14" rx="2.5" /><circle cx="8" cy="10.8" r="2" /><path d="M5.4 16.2c.7-1.7 4.5-1.7 5.2 0M14 9.5h5M14 13h5" /></>),
  doc: (<><path d="M6 3h8l4 4v14H6V3Z" /><path d="M14 3v4h4M9 12.5h6M9 16h6" /></>),
  inbox: (<><path d="M3 13.5h5l2 3h4l2-3h5" /><path d="M5 5h14l2 8.5V19H3v-5.5L5 5Z" /></>),
  ticket: (<><path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v1.5a2.5 2.5 0 0 0 0 5V16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1.5a2.5 2.5 0 0 0 0-5V8Z" /><path d="M13.5 6.5v2M13.5 11v2M13.5 15.5v2" /></>),
  coin: (<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5v9M9.2 9.3c0-1 1.2-1.8 2.8-1.8s2.8.8 2.8 1.8c0 2.5-5.6 1.7-5.6 4.2 0 1 1.2 1.8 2.8 1.8s2.8-.8 2.8-1.8" /></>),
  sparkles: (<><path d="m12 4 1.7 4.6L18 10l-4.3 1.4L12 16l-1.7-4.6L6 10l4.3-1.4L12 4Z" /><path d="m18.6 15 .8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2ZM5.4 15.5l.7 1.7 1.7.7-1.7.7-.7 1.7-.7-1.7-1.7-.7 1.7-.7.7-1.7Z" /></>),
  globe: (<><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.3 3.7 5.2 3.7 8.5s-1.3 6.2-3.7 8.5c-2.4-2.3-3.7-5.2-3.7-8.5s1.3-6.2 3.7-8.5Z" /></>),
  scale: (<><path d="M12 4v16M8 20h8M5 6h14" /><path d="m7 6-2.6 6a2.9 2.9 0 0 0 5.2 0L7 6Zm10 0-2.6 6a2.9 2.9 0 0 0 5.2 0L17 6Z" /></>),
  basket: (<><path d="M4 9h16l-1.4 9.8a2 2 0 0 1-2 1.7H7.4a2 2 0 0 1-2-1.7L4 9Z" /><path d="m8 9 4-6 4 6M9.5 13v3.5M14.5 13v3.5" /></>),
  bag: (<><path d="M6 8h12l1.2 12a1 1 0 0 1-1 1.1H5.8a1 1 0 0 1-1-1.1L6 8Z" /><path d="M9 10.5V6a3 3 0 0 1 6 0v4.5" /></>),
  leaf: (<><path d="M5 19C5 9.5 11.5 4 20 4c0 9-5 15-13 15" /><path d="M5 19c3-5 7-8.2 11-9.7" /></>),
  cup: (<><path d="M5 8.5h11v6.5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V8.5Z" /><path d="M16 10h1.3a2.4 2.4 0 0 1 0 4.8H16M8.5 3.5c0 1-1 1.2-1 2.3M12.5 3.5c0 1-1 1.2-1 2.3" /></>),
  droplet: <path d="M12 3s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11Z" />,
  cookie: (<><circle cx="12" cy="12" r="8.5" /><path d="M9 9.5h.01M14.5 8.5h.01M10 14.5h.01M15 14h.01M12 11.5h.01" /></>),
  wave: <path d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11m0-5.5a1.5 1.5 0 0 1 3 0V12m0-4.5a1.5 1.5 0 0 1 3 0V13m0-3a1.5 1.5 0 0 1 3 0v4a6 6 0 0 1-6 6c-2.5 0-4-1-5.4-2.9L4.6 14c-.8-1-.2-2.4 1.1-2.4.9 0 1.5.5 1.9 1.4L8 14.5" />,
  compass: (<><circle cx="12" cy="12" r="8.5" /><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" /></>),
  heart: <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z" />,
  heartOutline: <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z" />,
  device: (<><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>),
  link: (<><path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.6 1.7" /><path d="M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.6-1.7" /></>),
  map: (<><path d="m9 4 6 2 5-2v14l-5 2-6-2-5 2V6l5-2Z" /><path d="M9 4v14M15 6v14" /></>),
  starOutline: <path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8L12 3Z" />,
} as const;

const FILLED: ReadonlySet<keyof typeof PATHS> = new Set(["star", "play"]);

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 22,
  className,
  strokeWidth = 1.8,
}: {
  name: IconName;
  size?: number;
  className?: string;
  strokeWidth?: number;
}) {
  const filled = FILLED.has(name);
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={filled ? 0 : strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {PATHS[name] as ReactNode}
    </svg>
  );
}

/** Raw SVG string (for Leaflet divIcon HTML, which can't render JSX). */
export function iconSvg(name: IconName, size = 22, color = "currentColor"): string {
  const filled = FILLED.has(name);
  const paths = PATHS[name] as ReactNode;
  // Render the JSX paths to static markup via a tiny serializer: the paths
  // above are simple <path>/<circle>/<rect> elements, so we rebuild them.
  const inner = renderPathsToString(paths);
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="${filled ? color : "none"}" stroke="${color}" stroke-width="${filled ? 0 : 1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

function renderPathsToString(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(renderPathsToString).join("");
  if (typeof node === "object" && "props" in (node as { props: unknown })) {
    const el = node as { type: unknown; props: Record<string, unknown> };
    const children = renderPathsToString(el.props.children as ReactNode);
    if (el.type === Fragment || typeof el.type !== "string") return children;
    const attrs = Object.entries(el.props)
      .filter(([k]) => k !== "children")
      .map(([k, v]) => ` ${k === "className" ? "class" : k}="${String(v)}"`)
      .join("");
    return `<${el.type}${attrs}>${children}</${el.type}>`;
  }
  return "";
}
