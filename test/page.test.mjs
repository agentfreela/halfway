import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { after, before, test } from "node:test";

import { server } from "../scripts/serve.mjs";

const web = new URL("../web/", import.meta.url);
const read = (file) => readFileSync(new URL(file, web), "utf8");
const scripts = readdirSync(web).filter((file) => file.endsWith(".js"));
let home;

before(async () => {
  await new Promise((ready) => server.listen(0, ready));
  home = `http://localhost:${server.address().port}`;
});
after(() => server.close());

test("serves the page and every file it asks for", async () => {
  const linked = [...read("index.html").matchAll(/(?:href|src)="([\w./-]+\.\w+)"/g)];
  const imported = scripts.flatMap((file) => [...read(file).matchAll(/from "\.\/([\w.]+)"/g)]);
  const fetched = [
    ["", "vendor/stellar-sdk.min.js"],
    ["", "halfway.wasm"],
    ["", "network.json"],
    ["", "rates.json"],
  ];
  for (const [, file] of [["", ""], ...linked, ...imported, ...fetched]) {
    const { status } = await fetch(`${home}/${file}`);
    assert.equal(status, 200, file);
  }
});

test("serves nothing outside the page", async () => {
  for (const path of ["/..%2fpackage.json", "/%2e%2e/README.md", "/missing.js"]) {
    assert.equal((await fetch(home + path)).status, 404, path);
  }
});

test("every element the scripts look for is on the page", () => {
  const ids = new Set([...read("index.html").matchAll(/ id="([\w-]+)"/g)].map(([, id]) => id));
  const wanted = scripts.flatMap((file) => [...read(file).matchAll(/(?:\$|setText)\("([\w-]+)"/g)]);
  assert.ok(wanted.length > 20);
  for (const [, id] of wanted) assert.ok(ids.has(id), id);
});
