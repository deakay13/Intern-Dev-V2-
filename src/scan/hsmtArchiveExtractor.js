import fs from "fs/promises";
import { basename, join } from "path";
import {
  classifyYcktFileName,
  getYcktFileExtension,
  ycktFileNameOnly
} from "./hsmtYcktFileSelector.js";

export function parseSevenZipListOutput(stdout) {
  return String(stdout ?? "")
    .split(/\r?\n\r?\n/)
    .map((block) => Object.fromEntries(
      block.split(/\r?\n/)
        .map((line) => line.match(/^([^=]+?)\s*=\s*(.*)$/))
        .filter(Boolean)
        .map((match) => [match[1].trim(), match[2].trim()])
    ))
    .filter((entry) => entry.Path && entry.Folder !== "+");
}

export function selectArchivePdfEntry(entryPaths) {
  const candidates = entryPaths
    .filter((entryPath) => getYcktFileExtension(entryPath) === ".pdf")
    .map((entryPath) => ({
      archiveEntry: entryPath,
      ...classifyYcktFileName(ycktFileNameOnly(entryPath), {
        primarySourceRole: "archiveEntry",
        sourceRoles: ["archiveEntry"]
      })
    }));

  const selected = candidates.filter((candidate) =>
    candidate.selectionStatus === "selected" && candidate.selectionConfidence === "high"
  );

  if (selected.length === 1) {
    return {
      ok: true,
      archiveEntry: selected[0].archiveEntry,
      selectionStatus: "selected",
      selectionConfidence: "high",
      selectionReasons: selected[0].selectionReasons,
      selectedNameForScoring: selected[0].selectedNameForScoring,
      candidates
    };
  }

  if (selected.length > 1) {
    return {
      ok: false,
      reason: "ambiguous_pdf_selection",
      selectionStatus: "ambiguous",
      selectionConfidence: "ambiguous",
      selectionReasons: ["multiple_high_confidence_pdf_candidates"],
      candidates
    };
  }

  if (candidates.length > 0) {
    return {
      ok: false,
      reason: "no_yckt_pdf_in_archive",
      selectionStatus: "quarantined",
      selectionConfidence: "low",
      selectionReasons: ["no_high_confidence_pdf_candidate"],
      candidates
    };
  }

  return {
    ok: false,
    reason: "no_pdf_in_archive",
    selectionStatus: "rejected",
    selectionConfidence: "low",
    selectionReasons: ["no_pdf_candidates"],
    candidates
  };
}

export async function listArchiveEntries({
  archivePath,
  execFileFn,
  archiveToolPath = "7z",
  timeoutMs = 120000
}) {
  try {
    const result = await execFileFn(archiveToolPath, ["l", "-slt", archivePath], { timeout: timeoutMs });
    return {
      ok: true,
      entries: parseSevenZipListOutput(result?.stdout).map((entry) => entry.Path)
    };
  } catch (error) {
    return {
      ok: false,
      reason: error?.code === "ENOENT" ? "missing_7z" : "archive_list_failed",
      error: error?.message ?? String(error)
    };
  }
}

export async function extractSelectedArchivePdf({
  archivePath,
  extractDir,
  execFileFn,
  archiveToolPath = "7z",
  timeoutMs = 120000
}) {
  const listed = await listArchiveEntries({ archivePath, execFileFn, archiveToolPath, timeoutMs });
  if (!listed.ok) {
    return listed;
  }

  const selected = selectArchivePdfEntry(listed.entries);
  if (!selected.ok) {
    return {
      ...selected,
      entries: listed.entries
    };
  }

  await fs.rm(extractDir, { recursive: true, force: true }).catch(() => {});
  await fs.mkdir(extractDir, { recursive: true });

  try {
    await execFileFn(
      archiveToolPath,
      ["e", archivePath, selected.archiveEntry, `-o${extractDir}`, "-y"],
      { timeout: timeoutMs }
    );
  } catch (error) {
    return {
      ok: false,
      reason: error?.code === "ENOENT" ? "missing_7z" : "archive_extract_failed",
      error: error?.message ?? String(error),
      entries: listed.entries,
      selectionCandidates: selected.candidates
    };
  }

  const extractedPath = join(extractDir, basename(selected.archiveEntry));
  return {
    ok: true,
    extractedPath,
    archiveEntry: selected.archiveEntry,
    entries: listed.entries,
    selectionStatus: selected.selectionStatus,
    selectionConfidence: selected.selectionConfidence,
    selectionReasons: selected.selectionReasons,
    selectedNameForScoring: selected.selectedNameForScoring,
    selectionCandidates: selected.candidates
  };
}
