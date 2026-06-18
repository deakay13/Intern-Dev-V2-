import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { basename, join } from "node:path";
import test from "node:test";
import {
  extractSelectedArchivePdf,
  parseSevenZipListOutput,
  selectArchivePdfEntry
} from "../src/scan/hsmtArchiveExtractor.js";

test("parses 7z slt output and selects one YCKT PDF entry", () => {
  const entries = parseSevenZipListOutput([
    "Path = tai-lieu.zip",
    "Type = zip",
    "",
    "Path = folder/YCKT.pdf",
    "Folder = -",
    "Size = 10",
    "",
    "Path = folder/ban ve.pdf",
    "Folder = -",
    "Size = 20"
  ].join("\n"));

  assert.deepEqual(entries.map((entry) => entry.Path), [
    "tai-lieu.zip",
    "folder/YCKT.pdf",
    "folder/ban ve.pdf"
  ]);

  const selected = selectArchivePdfEntry(entries.map((entry) => entry.Path));
  assert.equal(selected.ok, true);
  assert.equal(selected.archiveEntry, "folder/YCKT.pdf");
});

test("extracts only the selected archive PDF entry", async (t) => {
  const root = await fs.mkdtemp(join(process.cwd(), "tmp-archive-test-"));
  const archivePath = join(root, "source.zip");
  const extractDir = join(root, "extract");
  const calls = [];

  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  await fs.writeFile(archivePath, "archive");

  async function execFileFn(_tool, args) {
    calls.push(args);
    if (args[0] === "l") {
      return {
        stdout: [
          "Path = source.zip",
          "",
          "Path = nested/YCKT.pdf",
          "Folder = -"
        ].join("\n")
      };
    }
    if (args[0] === "e") {
      const outputArg = args.find((arg) => String(arg).startsWith("-o"));
      const outputDir = outputArg.slice(2);
      await fs.mkdir(outputDir, { recursive: true });
      await fs.writeFile(join(outputDir, basename(args[2])), "%PDF-1.4\n");
      return { stdout: "" };
    }
    throw new Error(`unexpected args: ${args.join(" ")}`);
  }

  const result = await extractSelectedArchivePdf({
    archivePath,
    extractDir,
    execFileFn,
    archiveToolPath: "7z"
  });

  assert.equal(result.ok, true);
  assert.equal(result.archiveEntry, "nested/YCKT.pdf");
  assert.equal(await fs.readFile(result.extractedPath, "utf8"), "%PDF-1.4\n");
  assert.equal(calls[1][2], "nested/YCKT.pdf");
});
