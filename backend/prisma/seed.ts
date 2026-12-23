import { db } from "../src/db.js";

await db.company.upsert({ where: { id: "annapoorna" }, update: {}, create: { id: "annapoorna", name: "Shree Annapoorna Foods" } });
await db.outlet.upsert({ where: { id: "tnagar" }, update: {}, create: { id: "tnagar", companyId: "annapoorna", name: "T. Nagar" } });

// Test data only (rates from the sample token slip). The real menu comes from the import.
const items: [string, string, number][] = [["ghee-roast", "Ghee Roast", 110], ["meals", "South Indian Meals", 160], ["coffee", "Filter Coffee", 35]];
for (const [id, name, rupees] of items) {
  await db.menuItem.upsert({ where: { id }, update: {}, create: { id, companyId: "annapoorna", name } });
  await db.price.upsert({
    where: { outletId_itemId: { outletId: "tnagar", itemId: id } },
    update: { paise: rupees * 100 },
    create: { outletId: "tnagar", itemId: id, paise: rupees * 100 },
  });
}
await db.$disconnect();
console.log("Seeded");
