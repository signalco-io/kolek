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
export const tool = z.object({ name, version: safe(48) });
const app = z.object({ ...dated, name, stack: z.array(tool).max(64) });
const entry = z.object({
  ...dated,
  category: z.enum(categories),
  title: name,
  body: safe(4000).pipe(z.string().min(1, "Add some context.")),
  appId: id.nullable(),
});
const project = z
  .object({
    ...dated,
    name,
    description: safe(150),
    cover: z.enum(covers),
    pinned: z.boolean(),
    apps: z.array(app),
    entries: z.array(entry),
    ignored: z.array(safe(128).pipe(z.string().regex(/^[\w-]{1,60}\/[\w-]{1,60}$/))),
  })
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
export function suggestions(p: Project) {
  return p.apps.flatMap((a) =>
    rules
      .filter((r) =>
        a.stack.some(
          (t) =>
            t.name.toLowerCase() === r.technology.toLowerCase() && satisfies(t.version, r.range),
        ),
      )
      .map((rule) => {
        const key = `${a.id}/${rule.id}`;
        return { ...rule, key, app: a.name, ignored: p.ignored.includes(key) };
      }),
  );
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
    suggestions: suggestions(p).filter((s) => !s.ignored),
  };
}
export function agentSnapshot(data: Catalog) {
  return { version: 1, sample: data.sample, projects: data.projects.map(context) };
}
export const storageKey = "kolek.workspace.v1";

// Validate the exported format at the local tool boundary. Strip unknown fields.
const exportedSuggestion = z.object({
  id,
  technology: name,
  range: safe(64),
  title: name,
  body: safe(4000),
  key: safe(250),
  app: name,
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
