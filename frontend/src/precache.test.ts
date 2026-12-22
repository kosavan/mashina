import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { runInNewContext } from "node:vm";
import { expect, it } from "vitest";

it("precaches unvisited lazy modules and fonts, versions their content and excludes private files", () => {
  const root = mkdtempSync(join(tmpdir(), "mashina-precache-"));
  try {
    mkdirSync(join(root, "dist/assets/fonts"), { recursive: true });
    mkdirSync(join(root, "public"));
    mkdirSync(join(root, "dist/fonts"));
    for (const family of ["Onest", "Unbounded"])
      writeFileSync(join(root, "dist/fonts", family + ".woff2"), "font");
    const worker = readFileSync(new URL("../public/sw.js", import.meta.url));
    writeFileSync(join(root, "public/sw.js"), worker);
    writeFileSync(
      join(root, "dist/index.html"),
      '<script src="/assets/entry.js"></script>',
    );
    writeFileSync(join(root, "dist/assets/entry.js"), "// entry");
    writeFileSync(join(root, "dist/assets/settings.js"), "// lazy settings");
    writeFileSync(join(root, "dist/assets/fonts/local.woff2"), "font");
    writeFileSync(join(root, "dist/private-document.pdf"), "private");
    const build = () => {
      const result = spawnSync(
        process.execPath,
        [fileURLToPath(new URL("../scripts/precache.mjs", import.meta.url))],
        { cwd: root, encoding: "utf8" },
      );
      expect(result.status, result.stderr).toBe(0);
      return runInNewContext(
        readFileSync(join(root, "dist/sw.js"), "utf8") +
          ";({VERSION,PRECACHE,REMINDERS})",
        { self: { addEventListener() {} } },
      );
    };
    const first = build();
    for (const locale of ["en", "de", "fr", "es", "hi", "zh", "ar"]) {
      const path = `/manifest.${locale}.webmanifest`;
      expect(first.PRECACHE).toContain(path);
      const manifest = JSON.parse(
        readFileSync(join(root, "dist", path), "utf8"),
      );
      expect(manifest).toMatchObject({
        id: "/",
        start_url: "/",
        scope: "/",
        lang: locale,
        short_name: "MASHINA",
        dir: locale === "ar" ? "rtl" : "ltr",
      });
      expect(manifest.name + manifest.description).not.toMatch(/[а-яё]/i);
      expect(first.REMINDERS[locale]).not.toMatch(/[а-яё]/i);
    }
    expect(first.PRECACHE).toEqual(
      expect.arrayContaining([
        "/assets/entry.js",
        "/assets/settings.js",
        "/assets/fonts/local.woff2",
        "/fonts/Onest.woff2",
        "/fonts/Unbounded.woff2",
      ]),
    );
    expect(first.PRECACHE).not.toContain("/private-document.pdf");
    expect(
      first.PRECACHE.some((path: string) => path.startsWith("/api/")),
    ).toBe(false);
    writeFileSync(
      join(root, "dist/assets/settings.js"),
      "// changed lazy module",
    );
    const second = build();
    expect(second.VERSION).not.toBe(first.VERSION);
    writeFileSync(join(root, "dist/fonts/Onest.woff2"), "new font");
    expect(build().VERSION).not.toBe(second.VERSION);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
