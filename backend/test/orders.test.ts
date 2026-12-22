import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { app } from "../src/app.js";
import { db } from "../src/db.js";

let server: ReturnType<typeof app.listen>;
let base: string;
before(() => { server = app.listen(0); base = `http://localhost:${(server.address() as AddressInfo).port}/api/v1/orders`; });
after(async () => { server.close(); await db.$disconnect(); });

const post = async (url: string, body: unknown) => {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { code: r.status, body: await r.json() as any };
};
const get = async (url: string) => await (await fetch(url)).json() as any;
const order = (extra = {}) => ({
  outletId: "tnagar", source: "COUNTER",
  items: [{ itemId: "ghee-roast", qty: 1 }, { itemId: "coffee", qty: 2 }], ...extra,
});

test("all four sources are saved by name", async () => {
  for (const source of ["COUNTER", "CAPTAIN", "TABLE_QR", "ORDER_DESK"]) {
    const r = await post(base, order({ source, tableNo: 5 }));
    assert.equal(r.code, 201);
    assert.equal((await get(`${base}/${r.body.id}`)).source, source);
  }
});

test("client prices and totals are ignored", async () => {
  const r = await post(base, order({
    totalPaise: 1,
    items: [{ itemId: "ghee-roast", qty: 1, unitPaise: 1 }, { itemId: "coffee", qty: 2, price: 0 }],
  }));
  assert.equal(r.body.totalPaise, 18000);
});

test("illegal status change is refused and status stays", async () => {
  const { body } = await post(base, order());
  assert.equal((await post(`${base}/${body.id}/status`, { status: "COLLECTED" })).code, 409);
  assert.equal((await get(`${base}/${body.id}`)).status, "PLACED");
});

test("ready cannot go back after one minute", async () => {
  const { body } = await post(base, order());
  const url = `${base}/${body.id}/status`;
  await post(url, { status: "PREPARING" });
  await post(url, { status: "READY" });
  await db.order.update({ where: { id: body.id }, data: { readyAt: new Date(Date.now() - 61_000) } });
  assert.equal((await post(url, { status: "PREPARING" })).code, 409);
  assert.equal((await get(`${base}/${body.id}`)).status, "READY");
});

test("bad input is rejected", async () => {
  assert.equal((await post(base, order({ items: [{ itemId: "coffee", qty: -1 }] }))).code, 400);
  assert.equal((await post(base, order({ items: [{ itemId: "nope", qty: 1 }] }))).code, 422);
  assert.equal((await post(base, order({ source: "TABLE_QR" }))).code, 400);
});
