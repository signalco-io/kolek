import { type Catalog, type Category, type Cover, parseStack } from "./catalog.ts";

function example(
  cover: Cover,
  name: string,
  description: string,
  pinned: boolean,
  apps: [string, string][],
  notes: [Category, string, string][],
  day: number,
) {
  const updatedAt = new Date(Date.UTC(2026, 11, day, 10)).toISOString();
  return {
    id: cover,
    cover,
    name,
    description,
    pinned,
    updatedAt,
    ignored: [],
    apps: apps.map(([app, stack], i) => ({
      id: `${cover}-app-${i}`,
      name: app,
      stack: parseStack(stack),
      updatedAt,
    })),
    entries: notes.map(([category, title, body], i) => ({
      id: `${cover}-entry-${i}`,
      category,
      title,
      body,
      appId: null,
      updatedAt,
    })),
  };
}

// Fictional examples only. This module is included in the public static build.
export const sample: Catalog = {
  version: 1,
  sample: true,
  projects: [
    example(
      "forest",
      "Canopy",
      "Garden planning and plant care",
      true,
      [
        ["Garden", "Next.js@16.5.1, React@19.3.1, PostgreSQL@17.2, Vercel"],
        ["Field guide", "MDX, Vercel"],
        ["API", "Node.js@26.0.0, PostgreSQL@17.2"],
        ["Mobile", "Expo, TypeScript@6.0.1"],
      ],
      [
        [
          "Infrastructure",
          "Preview access",
          "Use the hosting dashboard with a team account. Request the preview viewer role from a project maintainer.",
        ],
        [
          "Design",
          "Plant labels",
          "Pair every plant illustration with its common name. Show the botanical name in details.",
        ],
        [
          "Prompt",
          "Review a garden change",
          "Compare the sowing calendar before and after this change. Flag missing months and crops with overlapping windows.",
        ],
      ],
      14,
    ),
    example(
      "mesa",
      "Mesa",
      "Bookings for independent studios",
      true,
      [
        ["Bookings", "Astro@5.4.0, TypeScript@5.8.2, Cloudflare"],
        ["Admin", "Vue@3.5.0, SQLite"],
      ],
      [
        [
          "Skill",
          "Check booking availability",
          "Test a new booking, a cancellation and an overlap in a local fixture. Compare the studio calendar after each step.",
        ],
      ],
      13,
    ),
    example(
      "coast",
      "Beacon",
      "Uptime monitoring and incident reports",
      false,
      [
        ["Status page", "Vue@3.5.0, Node.js@24.0.0, PostgreSQL@17.2"],
        ["Checks", "Go@1.25.0, Redis"],
        ["Reports", "Go@1.25.0"],
      ],
      [
        [
          "Note",
          "Status history",
          "Keep resolved incidents visible on the public timeline for 90 days.",
        ],
      ],
      12,
    ),
    example(
      "orbit",
      "Orbit",
      "Analytics for product teams",
      true,
      [
        ["Dashboard", "React@19.3.1, Vite@8.0.0, TypeScript@6.0.1"],
        ["Ingest", "Go@1.25.0, ClickHouse"],
      ],
      [
        [
          "Design",
          "Chart accessibility",
          "Use line patterns as well as color. Include a plain text summary of the trend.",
        ],
      ],
      11,
    ),
    example(
      "fields",
      "Watt",
      "Energy usage and forecasting",
      false,
      [["Forecast", "Python@3.13.0, FastAPI, PostgreSQL@17.2"]],
      [
        [
          "Infrastructure",
          "Development data",
          "Use synthetic meter readings for local work. The sample dataset covers a full year.",
        ],
      ],
      9,
    ),
    example(
      "tide",
      "Drift",
      "A journal for trips and trails",
      false,
      [
        ["Journal", "Svelte@5.0.0, TypeScript@6.0.1, Vercel"],
        ["Maps", "MapLibre, SQLite"],
      ],
      [
        [
          "Prompt",
          "Review offline maps",
          "List routes that rely on a network connection. Suggest a test for losing connectivity mid-trip.",
        ],
      ],
      8,
    ),
  ],
};
