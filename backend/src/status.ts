import type { OrderStatus } from "./generated/enums.js";

const NEXT: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ["PREPARING", "CANCELLED"],
  PREPARING: ["READY", "CANCELLED"],
  READY: ["COLLECTED", "PREPARING"],
  COLLECTED: [],
  CANCELLED: [],
};

const UNDO_MS = 60_000; // ready can be taken back within one minute

export function canMove(from: OrderStatus, to: OrderStatus, readyAt: Date | null) {
  if (!NEXT[from].includes(to)) return false;
  if (from === "READY" && to === "PREPARING") {
    return readyAt !== null && Date.now() - readyAt.getTime() <= UNDO_MS;
  }
  return true;
}
