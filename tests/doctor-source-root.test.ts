import { expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { doctor } from "../src/doctor.js";
import { terminalText } from "../src/render.js";
import { parseManifest } from "../src/validation.js";
import { snapshot } from "../src/verifier.js";

const cli = resolve("dist/cli.js");
async function fixture() {
  const cwd = await mkdtemp(join(tmpdir(), "handoff doctor root "));
  const external = join(cwd, "external");
  await mkdir(external);
  const manifest = parseManifest({
    schemaVersion: 2,
    constraints: [
      {
        id: "A",
        revision: 1,
        scope: "global",
        description: "Synthetic rule",
        source: "SOURCE-MUST-NOT-BE-INSPECTED",
      },
    ],
  });
  await writeFile(join(external, "constraints.json"), JSON.stringify(manifest));
  await writeFile(
    join(external, "handoff.json"),
    JSON.stringify(
      snapshot(manifest, "Resume", "staging", "2026-12-02T08:00:00Z"),
    ),
  );
  return { cwd, external };
}
async function invoke(cwd: string, args: string[]) {
  const p = Bun.spawn(["node", cli, "doctor", ...args], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
    p.exited,
  ]);
  return { out, err, code };
}
test("absent implicit config keeps cwd as source root despite external metadata overrides", async () => {
  const f = await fixture();
  try {
    const options = {
      scope: "staging",
      constraints: "external/constraints.json",
      handoff: "external/handoff.json",
    };
    const result = await doctor(f.cwd, options);
    expect(result.status).toBe("healthy");
    expect(result.diagnostics.filter((d) => d.code === "SOURCE_ROOT")).toEqual([
      {
        code: "SOURCE_ROOT",
        level: "info",
        path: f.cwd,
        message:
          "Source bindings resolve from this directory; metadata path overrides do not relocate it. No source files were inspected.",
      },
    ]);
    expect(result.paths.constraints).toBe(join(f.external, "constraints.json"));
    expect(Object.keys(result).sort()).toEqual([
      "diagnostics",
      "notice",
      "packageVersion",
      "paths",
      "schemaVersion",
      "scope",
      "status",
    ]);
    const node = Bun.spawnSync(["node", "-p", "process.cwd()"], { cwd: f.cwd });
    expect(node.exitCode).toBe(0);
    const root = node.stdout.toString().trim();
    const args = [
      "--scope",
      "staging",
      "--constraints",
      options.constraints,
      "--handoff",
      options.handoff,
    ];
    const json = await invoke(f.cwd, [...args, "--format", "json"]);
    expect(json.code).toBe(0);
    expect(json.err).toBe("");
    expect(
      JSON.parse(json.out).diagnostics.find(
        (d: { code: string }) => d.code === "SOURCE_ROOT",
      ).path,
    ).toBe(root);
    const text = await invoke(f.cwd, args);
    expect(text.code).toBe(0);
    expect(text.out).toContain("INFO SOURCE_ROOT");
    expect(text.out).toContain(`| ${terminalText(root)}`);
    expect(text.out).toContain("No source files were inspected.");
    const missing = await doctor(f.cwd, {
      ...options,
      constraints: "missing.json",
    });
    expect(missing.status).toBe("attention");
    expect(
      missing.diagnostics.find((d) => d.code === "SOURCE_ROOT")?.path,
    ).toBe(f.cwd);
    expect(missing.diagnostics.find((d) => d.code === "MANIFEST")?.level).toBe(
      "error",
    );
    await writeFile(join(f.external, "handoff.json"), "{}");
    const attention = await invoke(f.cwd, [...args, "--format", "json"]);
    expect(attention.code).toBe(1);
    expect(JSON.parse(attention.out).status).toBe("attention");
    expect(
      JSON.parse(attention.out).diagnostics.find(
        (d: { code: string }) => d.code === "SOURCE_ROOT",
      ).level,
    ).toBe("info");
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});

test.skipIf(process.platform === "win32")(
  "config file symlink retains its lexical directory without claiming canonical resolution",
  async () => {
    const f = await fixture();
    try {
      const config = join(f.external, "config.json");
      await writeFile(
        config,
        JSON.stringify({
          schemaVersion: 1,
          scope: "staging",
          constraints: "external/constraints.json",
          handoff: "external/handoff.json",
        }),
      );
      await symlink(config, join(f.cwd, "alias.json"));
      const r = await doctor(f.cwd, { config: "alias.json" });
      expect(r.status).toBe("healthy");
      expect(r.diagnostics.find((d) => d.code === "SOURCE_ROOT")?.path).toBe(
        f.cwd,
      );
      expect(r.paths.constraints).toBe(join(f.external, "constraints.json"));
      expect(r.diagnostics.find((d) => d.code === "SYMLINK")?.level).toBe(
        "info",
      );
    } finally {
      await rm(f.cwd, { recursive: true, force: true });
    }
  },
);
test("external configuration and explicit profiles report the config directory rather than input directory", async () => {
  const f = await fixture();
  try {
    const config = join(f.external, "config.json");
    await mkdir(join(f.external, "metadata"));
    for (const name of ["constraints.json", "handoff.json"])
      await writeFile(
        join(f.external, "metadata", name),
        await readFile(join(f.external, name)),
      );
    await writeFile(
      config,
      JSON.stringify({
        schemaVersion: 2,
        profiles: {
          stage: {
            scope: "staging",
            constraints: "metadata/constraints.json",
            handoff: "metadata/handoff.json",
          },
        },
      }),
    );
    const before = await readFile(config);
    const r = await doctor(f.cwd, { config, profile: "stage" });
    expect(r.status).toBe("healthy");
    expect(r.profile).toBe("stage");
    expect(r.diagnostics.find((d) => d.code === "SOURCE_ROOT")?.path).toBe(
      f.external,
    );
    expect(r.paths.constraints).toBe(
      join(f.external, "metadata/constraints.json"),
    );
    const json = await invoke(f.cwd, [
      "--config",
      "external/config.json",
      "--profile",
      "stage",
      "--format",
      "json",
    ]);
    expect(json.code).toBe(0);
    const root = JSON.parse(json.out).diagnostics.find(
      (d: { code: string }) => d.code === "SOURCE_ROOT",
    );
    expect(root.path).toBe(resolve(JSON.parse(json.out).paths.config, ".."));
    expect(await readFile(config)).toEqual(before);
    const override = await doctor(f.cwd, {
      config,
      scope: "staging",
      constraints: "external/constraints.json",
      handoff: "external/handoff.json",
    });
    expect(override.status).toBe("healthy");
    expect(
      override.diagnostics.find((d) => d.code === "SOURCE_ROOT")?.path,
    ).toBe(f.external);
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});
test("invalid configuration or profile never claims a resolved source root", async () => {
  const f = await fixture();
  try {
    for (const bytes of ["{", JSON.stringify({ schemaVersion: 9 })]) {
      await writeFile(join(f.cwd, ".handoff-check.json"), bytes);
      const r = await doctor(f.cwd, { scope: "staging" });
      expect(r.status).toBe("attention");
      expect(r.diagnostics.some((d) => d.code === "SOURCE_ROOT")).toBe(false);
      const json = await invoke(f.cwd, [
        "--scope",
        "staging",
        "--format",
        "json",
      ]);
      expect(json.code).toBe(1);
      expect(
        JSON.parse(json.out).diagnostics.some(
          (d: { code: string }) => d.code === "SOURCE_ROOT",
        ),
      ).toBe(false);
      const text = await invoke(f.cwd, ["--scope", "staging"]);
      expect(text.code).toBe(1);
      expect(text.out).not.toContain("SOURCE_ROOT");
    }
    await writeFile(
      join(f.cwd, ".handoff-check.json"),
      JSON.stringify({
        schemaVersion: 2,
        profiles: { stage: { scope: "staging" } },
      }),
    );
    await expect(doctor(f.cwd, { profile: "missing" })).rejects.toThrow(
      "Unknown profile",
    );
    const missing = await invoke(f.cwd, [
      "--profile",
      "missing",
      "--format",
      "json",
    ]);
    expect(missing.code).toBe(2);
    expect(missing.out).toBe("");
    expect(missing.err).not.toContain("SOURCE_ROOT");
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});
