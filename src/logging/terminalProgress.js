export function createTerminalProgress(label, {
  enabled = process.env.TERMINAL_PROGRESS !== "false",
  stream = process.stdout
} = {}) {
  let active = false;
  let lastText = "";

  function render(message) {
    if (!enabled || !stream?.write) {
      return;
    }
    const text = `${label} ${message}`;
    const clear = lastText.length > text.length
      ? " ".repeat(lastText.length - text.length)
      : "";
    stream.write(`\r${text}${clear}`);
    active = true;
    lastText = text;
  }

  function finish(message = "") {
    if (!enabled || !stream?.write) {
      return;
    }
    if (message) {
      render(message);
    }
    if (active) {
      stream.write("\n");
    }
    active = false;
    lastText = "";
  }

  function line(message) {
    finish();
    stream.write(`${label} ${message}\n`);
  }

  return {
    update: render,
    finish,
    line
  };
}
