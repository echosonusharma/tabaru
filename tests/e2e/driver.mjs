// Minimal Chrome DevTools Protocol driver on Node built-ins, so e2e tests need no dependency.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function poll(check, what, timeout = 8000) {
  const deadline = Date.now() + timeout;
  let last;
  do {
    try {
      last = await check();
      if (last) return last;
    } catch (error) {
      last = error;
    }
    await sleep(50);
  } while (Date.now() < deadline);
  throw new Error(`Timed out waiting for ${what}; last: ${last instanceof Error ? last.message : JSON.stringify(last)}`);
}

/** Test site: /stale pages contain an overlay left behind by a dead extension instance. */
function startSite() {
  const server = http.createServer((request, response) => {
    const stale = request.url === "/stale" ? "<div data-tabaru-container></div>" : "";
    response.setHeader("content-type", "text/html");
    response.end(`<title>Page ${encodeURI(request.url)}</title><body>${stale}</body>`);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

export async function launch(extensionDir) {
  const profile = mkdtempSync(join(tmpdir(), "tabaru-e2e-"));
  const server = await startSite();
  const browser = spawn(process.env.CHROMIUM ?? "chromium", [
    "--headless=new",
    "--no-first-run",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    `--load-extension=${extensionDir}`,
    `--disable-extensions-except=${extensionDir}`,
    "--disable-features=DisableLoadExtensionCommandLineSwitch",
    // A plain-http origin that is not localhost, so it is not a secure context.
    "--host-resolver-rules=MAP plain.test 127.0.0.1",
    "about:blank",
  ], { stdio: "ignore" });
  const exited = new Promise((resolve) => browser.once("exit", resolve));

  const portFile = join(profile, "DevToolsActivePort");
  const [port, path] = await poll(() => {
    const lines = existsSync(portFile) && readFileSync(portFile, "utf8").split("\n");
    return lines && lines.length >= 2 && lines;
  }, "Chromium to start");
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });

  let nextId = 0;
  const pending = new Map();
  const exceptions = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === "Runtime.exceptionThrown") {
      const { exceptionDetails } = message.params;
      exceptions.push(exceptionDetails.exception?.description ?? exceptionDetails.text);
    }
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    pending.set(++nextId, { resolve, reject });
    socket.send(JSON.stringify({ id: nextId, method, params, sessionId }));
  });

  async function attach(targetId) {
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    await send("Runtime.enable", {}, sessionId);
    return {
      targetId,
      send: (method, params) => send(method, params, sessionId),
      async eval(expression) {
        const { result, exceptionDetails } = await send(
          "Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId
        );
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        return result.value;
      },
      type: (text) => send("Input.insertText", { text }, sessionId),
      async press(key) {
        const windowsVirtualKeyCode = { Enter: 13, Escape: 27, ArrowUp: 38, ArrowDown: 40 }[key];
        const event = { key, code: key, windowsVirtualKeyCode };
        await send("Input.dispatchKeyEvent", { ...event, type: "keyDown", text: key === "Enter" ? "\r" : undefined }, sessionId);
        await send("Input.dispatchKeyEvent", { ...event, type: "keyUp" }, sessionId);
      },
    };
  }

  const findWorker = async () => (await send("Target.getTargets")).targetInfos.find((t) => t.type === "service_worker");
  const firstWorker = await poll(findWorker, "the service worker");

  return {
    exceptions,
    send,
    url: (path, host = "127.0.0.1") => `http://${host}:${server.address().port}${path}`,
    extensionUrl: (path) => new URL(path, firstWorker.url).href,
    worker: async () => attach((await poll(findWorker, "the service worker")).targetId),
    stopWorker: async () => {
      await send("Target.closeTarget", { targetId: (await findWorker()).targetId });
      await poll(async () => !(await findWorker()), "the service worker to stop");
    },
    async open(url) {
      const { targetId } = await send("Target.createTarget", { url });
      const page = await attach(targetId);
      await poll(() => page.eval("document.readyState === 'complete' && location.href !== 'about:blank'"), url);
      return page;
    },
    async close() {
      await send("Browser.close").catch(() => {});
      await exited;
      server.close();
      rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}
