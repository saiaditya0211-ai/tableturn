import express, { type ErrorRequestHandler } from "express";
import { z } from "zod";
import { db } from "./db.js";
import { canMove } from "./status.js";

// zod drops unknown keys, so any price or total sent by the client is ignored
const createOrder = z.object({
  outletId: z.string().min(1),
  source: z.enum(["COUNTER", "CAPTAIN", "TABLE_QR", "ORDER_DESK"]),
  tableNo: z.number().int().positive().optional(),
  items: z.array(z.object({
    itemId: z.string().min(1),
    qty: z.number().int().min(1).max(100),
  })).min(1).max(50),
}).refine(o => !["CAPTAIN", "TABLE_QR"].includes(o.source) || o.tableNo !== undefined,
  { message: "tableNo is required for captain and table QR orders", path: ["tableNo"] });

const changeStatus = z.object({
  status: z.enum(["PLACED", "PREPARING", "READY", "COLLECTED", "CANCELLED"]),
});

const withLines = (id: string) => db.order.findUnique({ where: { id }, include: { lines: true } });

export const app = express();
app.use(express.json());
app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.post("/api/v1/orders", async (req, res) => {
  const body = createOrder.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid order", details: body.error.issues });
  const { outletId, source, tableNo, items } = body.data;

  const prices = await db.price.findMany({
    where: { outletId, itemId: { in: items.map(i => i.itemId) }, item: { active: true } },
    include: { item: true },
  });
  const byId = new Map(prices.map(p => [p.itemId, p]));
  const missing = items.filter(i => !byId.has(i.itemId)).map(i => i.itemId);
  if (missing.length) return res.status(422).json({ error: "Items not on sale at this outlet", items: missing });

  const lines = items.map(i => {
    const p = byId.get(i.itemId)!;
    return { itemId: i.itemId, name: p.item.name, qty: i.qty, unitPaise: p.paise };
  });
  const totalPaise = lines.reduce((sum, l) => sum + l.qty * l.unitPaise, 0);

  const order = await db.order.create({
    data: { outletId, source, tableNo, totalPaise, lines: { create: lines } },
    include: { lines: true },
  });
  res.status(201).json(order);
});

app.get("/api/v1/orders/:id", async (req, res) => {
  const order = await withLines(req.params.id);
  if (!order) return res.status(404).json({ error: "Not found" });
  res.json(order);
});

app.post("/api/v1/orders/:id/status", async (req, res) => {
  const body = changeStatus.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid status" });
  const to = body.data.status;

  const order = await db.order.findUnique({ where: { id: req.params.id } });
  if (!order) return res.status(404).json({ error: "Not found" });
  if (!canMove(order.status, to, order.readyAt)) {
    return res.status(409).json({ error: `Cannot move from ${order.status} to ${to}` });
  }

  // Update only if the status is unchanged, so two requests cannot both succeed
  const { count } = await db.order.updateMany({
    where: { id: order.id, status: order.status },
    data: { status: to, readyAt: to === "READY" ? new Date() : null },
  });
  if (count === 0) return res.status(409).json({ error: "Order changed, reload and retry" });
  res.json(await withLines(order.id));
});

const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err?.type === "entity.parse.failed") return void res.status(400).json({ error: "Invalid JSON" });
  console.error(err);
  res.status(500).json({ error: "Server error" });
};
app.use(onError);
