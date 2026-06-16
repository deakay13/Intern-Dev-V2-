import assert from "node:assert/strict";
import { test } from "node:test";
import { createTerminalProgress } from "../src/logging/terminalProgress.js";

function memoryStream() {
  const writes = [];
  return {
    writes,
    write(chunk) {
      writes.push(chunk);
    }
  };
}

test("terminal progress updates on one line and clears longer previous text", () => {
  const stream = memoryStream();
  const progress = createTerminalProgress("[Flow]", { stream });

  progress.update("processed=1000/8000");
  progress.update("done");
  progress.finish();

  assert.equal(stream.writes[0], "\r[Flow] processed=1000/8000");
  assert.match(stream.writes[1], /^\r\[Flow\] done\s+$/);
  assert.equal(stream.writes[2], "\n");
});

test("terminal progress can be disabled without writing to stream", () => {
  const stream = memoryStream();
  const progress = createTerminalProgress("[Flow]", { enabled: false, stream });

  progress.update("ignored");
  progress.finish("ignored");

  assert.deepEqual(stream.writes, []);
});

test("terminal progress line writes a standalone log after finishing active progress", () => {
  const stream = memoryStream();
  const progress = createTerminalProgress("[Flow]", { stream });

  progress.update("running");
  progress.line("retrying");

  assert.deepEqual(stream.writes, [
    "\r[Flow] running",
    "\n",
    "[Flow] retrying\n"
  ]);
});
