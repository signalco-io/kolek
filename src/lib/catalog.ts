import satisfies from "semver/functions/satisfies.js";
import { z } from "zod";

export const covers = ["forest", "mesa", "coast", "orbit", "fields", "tide"] as const;
export type Cover = (typeof covers)[number];
export const categories = ["Infrastructure", "Prompt", "Skill", "Design", "Note"] as const;
export type Category = (typeof categories)[number];

// A safety net for common pasted credentials, not a way to make secrets safe.
const credentials =
  /klk_(?:seed_[\w-]{43}|[a-f0-9]{64}\.[\w-]{43})|-----BEGIN [\w ]*PRIVATE KEY-----|\b(?:gh[pousr]_|github_pat_|sk[-_](?:live_|test_|proj-)?|AKIA|ASIA|xox[baprs]-)[a-zA-Z0-9_-]{12,}|\bbearer\s+\S+|\b\w+:\/\/[^\s/]*@|\b(?:password|passwd|secret|token|api[-_ ]?key|authorization|access[-_ ]?key|client[-_ ]?secret|database_url|signature|sig)["']?\s*[:=]\s*\S+|\beyJ[\w-]+\.[\w-]+\.[\w-]+/i;
export const safe = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((s) => !credentials.test(s), {
      message: "Remove credentials or signed links. Describe how to request access instead.",
    });
export const name = safe(72).pipe(z.string().min(1, "Enter a name."));
export const id = z.string().regex(/^[\w-]{1,60}$/);
const dated = { id, updatedAt: z.iso.datetime() };
// App classifications, stack groups and findings come from the inventory.
// They are deliberately open-ended so agents can describe new platforms and features.
export const labels = z.array(name).max(12);
export const observation = z.object({
  title: name,
  body: safe(1200).pipe(z.string().min(1)),
  source: safe(250).pipe(z.string().min(1)),
  updatedAt: z.iso.datetime(),
});
export type Observation = z.infer<typeof observation>;
const knowledge = z.array(observation).max(32).optional();
export const tool = z.object({
  name,
  version: safe(48),
  category: name.optional(),
  knowledge,
  updatedAt: z.iso.datetime().optional(),
});
const app = z.object({
  ...dated,
  name,
  types: labels.optional(),
  knowledge,
  stack: z.array(tool).max(64),
});
const entry = z.object({
  ...dated,
  category: z.enum(categories),
  title: name,
  body: safe(4000).pipe(z.string().min(1, "Add some context.")),
  appId: id.nullable(),
});
export const suggestionKey = z.string().regex(/^[\w-]{1,60}\/[\w-]{1,60}$/);
export const evidence = safe(600).pipe(z.string().min(1, "Describe the result."));
const completion = z.object({
  key: suggestionKey,
  completedAt: z.iso.datetime(),
  summary: evidence,
  verification: evidence,
});

// Only accept small, self-contained, single-frame WebP thumbnails. A fixed
// image type avoids remote requests, SVG, arbitrary URLs and embedded metadata.
function thumbnail(max: number, width: number, height: number) {
  return z
    .string()
    .max(Math.ceil(max / 3) * 4)
    .refine((value) => {
      if (value.length > Math.ceil(max / 3) * 4 || !/^UklGR[A-Za-z0-9+/]+={0,2}$/.test(value))
        return false;
      try {
        const raw = atob(value);
        if (raw.length > max || raw.length < 30 || btoa(raw) !== value) return false;
        const bytes = new DataView(Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer);
        if (
          raw.slice(0, 4) !== "RIFF" ||
          raw.slice(8, 12) !== "WEBP" ||
          bytes.getUint32(4, true) !== raw.length - 8
        )
          return false;
        let image = false;
        for (let offset = 12; offset < raw.length; ) {
          const tag = raw.slice(offset, offset + 4);
          const size = bytes.getUint32(offset + 4, true);
          const start = offset + 8;
          offset = start + size + (size % 2);
          if (image || offset > raw.length || !size) return false;
          if (tag === "ALPH") continue;
          if (tag === "VP8X") {
            if (
              start !== 20 ||
              size !== 10 ||
              bytes.getUint8(start) & ~16 ||
              (bytes.getUint32(start + 4, true) & 0xffffff) >= width ||
              bytes.getUint32(start + 6, true) >>> 8 >= height
            )
              return false;
          } else if (tag === "VP8 ") {
            if (
              size < 10 ||
              raw.slice(start + 3, start + 6) !== "\x9d\x01\x2a" ||
              bytes.getUint16(start + 6, true) > width ||
              bytes.getUint16(start + 8, true) > height
            )
              return false;
            image = true;
          } else if (tag === "VP8L") {
            const bits = bytes.getUint32(start + 1, true);
            if (
              size < 5 ||
              raw[start] !== "\x2f" ||
              (bits & 16383) >= width ||
              ((bits >>> 14) & 16383) >= height
            )
              return false;
            image = true;
          } else return false;
        }
        return image;
      } catch {
        return false;
      }
    }, "Choose a smaller WebP thumbnail without metadata.");
}
export const favicon = thumbnail(4096, 64, 64);
export const screenshot = thumbnail(32768, 960, 420);
const project = z
  .object({
    ...dated,
    name,
    description: safe(150),
    cover: z.enum(covers),
    pinned: z.boolean(),
    apps: z.array(app),
    entries: z.array(entry),
    ignored: z.array(suggestionKey),
    completed: z.array(completion).optional(),
    favicon: favicon.optional(),
    screenshot: screenshot.optional(),
  })
  .refine((p) => {
    const keys = p.completed?.map((c) => c.key) ?? [];
    return (
      new Set(keys).size === keys.length &&
      keys.every((k) => !p.ignored.includes(k) && p.apps.some((a) => k.startsWith(`${a.id}/`)))
    );
  }, "Invalid suggestion decision")
  .refine(
    (p) => p.entries.every((e) => !e.appId || p.apps.some((a) => a.id === e.appId)),
    "Unknown app",
  );
export const catalog = z
  .object({ version: z.literal(1), sample: z.boolean(), projects: z.array(project) })
  .refine(({ projects }) => {
    const ids = projects.flatMap((p) => [
      p.id,
      ...p.apps.map((a) => a.id),
      ...p.entries.map((e) => e.id),
    ]);
    return new Set(ids).size === ids.length;
  }, "Duplicate IDs");
export type Project = z.infer<typeof project>;
export type App = z.infer<typeof app>;
export type Entry = z.infer<typeof entry>;
export type Catalog = z.infer<typeof catalog>;
export type Tool = z.infer<typeof tool>;

// Replace the selected stack while keeping observations on retained packages.
export function mergeStack(previous: Tool[], incoming: Tool[], now: string) {
  return incoming.map((next) => {
    // A library and the service it connects to can differ only in case.
    const old = previous.find((item) => item.name === next.name);
    const merged = { ...old, ...next };
    if (
      old &&
      old.version === merged.version &&
      old.category === merged.category &&
      old.knowledge === merged.knowledge
    )
      return old;
    return { ...merged, updatedAt: now };
  });
}
export function parseStack(text: string): Tool[] {
  if (credentials.test(text)) throw new Error("Remove credentials from the technology list.");
  return text
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const at = item.lastIndexOf("@");
      return at > 0
        ? { name: item.slice(0, at).trim(), version: item.slice(at + 1).trim() }
        : { name: item, version: "" };
    });
}
export function formatTool(item: Tool) {
  return item.name + (item.version ? `@${item.version}` : "");
}
export function technologies(p: Project) {
  return [...new Set(p.apps.flatMap((a) => a.stack.map((t) => t.name)))];
}

const rules = [
  {
    id: "cache-v1",
    technology: "Next.js",
    range: ">=16.0.0",
    title: "Evaluate Cache Components",
    body: "Try caching a read-heavy view. Compare repeat navigation and check that personalized data stays private.",
  },
  {
    id: "forms-v1",
    technology: "React",
    range: ">=19.0.0",
    title: "Review form actions",
    body: "Check whether a manual submit handler can use a form action. Keep pending, failure and retry states accessible.",
  },
  {
    id: "image-v1",
    technology: "Astro",
    range: ">=5.0.0",
    title: "Check responsive images",
    body: "Test the largest image at mobile and desktop widths. Compare delivered bytes before and after adding responsive sources.",
  },
];
export function appSuggestions(p: Project, a: App) {
  return rules
    .filter(
      (r) =>
        p.completed?.some((c) => c.key === `${a.id}/${r.id}`) ||
        a.stack.some(
          (t) =>
            t.name.toLowerCase() === r.technology.toLowerCase() && satisfies(t.version, r.range),
        ),
    )
    .map((rule) => {
      const key = `${a.id}/${rule.id}`;
      const completed = p.completed?.find((c) => c.key === key);
      return {
        ...rule,
        key,
        appId: a.id,
        app: a.name,
        ignored: p.ignored.includes(key),
        ...(completed ? { completed } : {}),
      };
    });
}
export function suggestions(p: Project) {
  return p.apps.flatMap((a) => appSuggestions(p, a));
}
export function appContext(p: Project, a: App) {
  return {
    ...a,
    entries: p.entries.filter((e) => e.appId === a.id),
    suggestions: appSuggestions(p, a).filter(isOpen),
  };
}
export function isOpen(s: ReturnType<typeof suggestions>[number]) {
  return !s.ignored && !s.completed;
}
export function context(p: Project) {
  const { id, name, description, updatedAt, apps, entries } = p;
  return {
    id,
    name,
    description,
    updatedAt,
    apps,
    entries,
    suggestions: suggestions(p).filter(isOpen),
  };
}
export function agentSnapshot(data: Catalog) {
  return { version: 1, sample: data.sample, projects: data.projects.map(context) };
}

// Validate the exported format at the local tool boundary. Strip unknown fields.
const exportedSuggestion = z.object({
  id,
  technology: name,
  range: safe(64),
  title: name,
  body: safe(4000),
  key: safe(250),
  app: name,
  appId: id.optional(),
  ignored: z.literal(false),
});
export const snapshotSchema = z.object({
  version: z.literal(1),
  sample: z.boolean(),
  projects: z.array(
    z.object({
      ...dated,
      name,
      description: safe(150),
      apps: z.array(app),
      entries: z.array(entry),
      suggestions: z.array(exportedSuggestion),
    }),
  ),
});
