const { connectDB, closeDB } = require("../config/db");
const modelExports = require("../models");

function getAllRegisteredModels() {
  return Object.entries(modelExports)
    .filter(([, value]) => value && typeof value.init === "function" && value.collection && value.schema)
    .map(([name, model]) => ({ name, model }));
}

async function checkIndexes() {
  await connectDB();
  const models = getAllRegisteredModels();
  console.log(`=== KIỂM TRA INDEXES TOÀN BỘ ${models.length} MODELS ===`);

  for (const m of models) {
    await m.model.init(); // Đảm bảo indexes đã được đồng bộ
    const indexes = await m.model.collection.indexes();
    console.log(`\n📌 Model [${m.name}] (collection: ${m.model.collection.collectionName}) có ${indexes.length} indexes:`);
    indexes.forEach((idx) => {
      console.log(
        `  - Tên: "${idx.name}", Khóa:`,
        JSON.stringify(idx.key),
        idx.unique ? "[UNIQUE]" : "",
        idx.expireAfterSeconds ? `[TTL ${idx.expireAfterSeconds}s]` : ""
      );
    });
  }

  await closeDB();
  process.exit(0);
}

if (require.main === module) {
  checkIndexes().catch(async (err) => {
    console.error("Lỗi:", err);
    await closeDB();
    process.exit(1);
  });
}

module.exports = { getAllRegisteredModels, checkIndexes };
