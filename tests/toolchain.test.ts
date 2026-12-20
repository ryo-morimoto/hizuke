import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "tsdown";
import { afterAll, describe, expect, test } from "vitest";

// ワークスペースの骨組みが動くことだけを確かめる。ドメインの振る舞いは見ない。

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

interface ExportTarget {
  readonly "@hizuke/source": string;
  readonly types: string;
  readonly default: string;
}

interface Manifest {
  readonly name: string;
  readonly type: string;
  readonly dependencies?: Record<string, string>;
  readonly exports: { readonly ".": ExportTarget };
}

const packages = [
  { dir: "packages/hizuke", name: "hizuke" },
  { dir: "packages/locale-ja", name: "@hizuke/locale-ja" },
] as const;

function readManifest(dir: string): Manifest {
  return JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8")) as Manifest;
}

const outDirs: string[] = [];
afterAll(() => {
  for (const dir of outDirs) rmSync(dir, { recursive: true, force: true });
});

describe("workspace packages", () => {
  test("hizuke can be imported by package name", async () => {
    const mod: object = await import("hizuke");
    expect(typeof mod).toBe("object");
  });

  test("@hizuke/locale-ja can be imported by package name", async () => {
    const mod: object = await import("@hizuke/locale-ja");
    expect(typeof mod).toBe("object");
  });

  test.each(packages)("$name is ESM only and has no runtime dependencies", ({ dir, name }) => {
    const manifest = readManifest(dir);
    expect(manifest.name).toBe(name);
    expect(manifest.type).toBe("module");
    expect(manifest.dependencies ?? {}).toEqual({});
    expect(manifest.exports["."].default).toMatch(/\.js$/);
  });

  test.each(packages)(
    "$name builds with tsdown into the files its exports name",
    async ({ dir }) => {
      const manifest = readManifest(dir);
      const cwd = join(root, dir);
      const outDir = mkdtempSync(join(tmpdir(), "hizuke-build-"));
      outDirs.push(outDir);

      await build({ cwd, config: join(cwd, "tsdown.config.ts"), outDir, logLevel: "error" });

      const target = manifest.exports["."];
      const js = join(outDir, target.default.replace(/^\.\/dist\//, ""));
      const dts = join(outDir, target.types.replace(/^\.\/dist\//, ""));
      expect(existsSync(js)).toBe(true);
      expect(existsSync(dts)).toBe(true);

      const built: object = await import(pathToFileURL(js).href);
      expect(typeof built).toBe("object");
    },
    60_000,
  );
});
