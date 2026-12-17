import { test, expect } from "vitest";
import { systemHistory } from "./Systems";
import type { Entry } from "./types";
test("system history respects tags, part descriptions, deletions and order", () => {
  const sample = [
    {
      kind: "maintenance",
      occurred_at: "2026-01-01",
      maintenance_groups: ["brakes"],
    },
    {
      kind: "expense",
      occurred_at: "2026-02-01",
      items: [{ name: "Колодки" }],
    },
    { kind: "expense", description: "Тормоза", deleted: true },
    { kind: "fuel", description: "Тормоза" },
  ] as unknown as Entry[];
  expect(systemHistory(sample, 2)).toEqual([sample[1], sample[0]]);
  expect(systemHistory(sample, 0)).toEqual([]);
});
