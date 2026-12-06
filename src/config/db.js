const mongoose = require("mongoose");
const env = require("./env");
const logger = require("../utils/logger");

let cachedPromise = null;
let listenersRegistered = false;

// Tắt autoIndex trong production để tránh Mongoose quét toàn bộ index mỗi khi cold start
if (process.env.NODE_ENV === "production" || process.env.VERCEL) {
  mongoose.set("autoIndex", false);
}

function registerConnectionListeners() {
  if (listenersRegistered || !mongoose.connection || typeof mongoose.connection.on !== "function") {
    return;
  }
  listenersRegistered = true;

  mongoose.connection.on("disconnected", () => {
    cachedPromise = null;
    logger.warn("MongoDB disconnected; cleared cached connection promise.");
  });

  mongoose.connection.on("error", (err) => {
    cachedPromise = null;
    logger.error({ err }, "MongoDB connection error; cleared cached connection promise.");
  });
}

const connectDB = async () => {
  registerConnectionListeners();

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (cachedPromise && mongoose.connection.readyState === 0) {
    cachedPromise = null;
  }

  if (!cachedPromise) {
    const opts = {
      bufferCommands: false, // Tắt buffering trong serverless để không treo truy vấn
      serverSelectionTimeoutMS: 5000,
      maxPoolSize: 5,        // Tối ưu hóa connection pool cho Atlas M0 Serverless
      minPoolSize: 0,
      maxIdleTimeMS: 30000,
      socketTimeoutMS: 30000,
      connectTimeoutMS: 10000,
    };

    cachedPromise = mongoose
      .connect(env.MONGODB_URI, opts)
      .then((mongooseInstance) => {
        logger.info({ host: mongooseInstance.connection.host }, "Kết nối MongoDB thành công");
        return mongooseInstance.connection;
      })
      .catch((err) => {
        cachedPromise = null;
        logger.error({ err }, "Lỗi kết nối MongoDB");
        throw err;
      });
  }

  return cachedPromise;
};

const closeDB = async () => {
  if (mongoose.connection.readyState >= 1) {
    await mongoose.connection.close();
  }
  cachedPromise = null;
  logger.info("Đã đóng kết nối MongoDB.");
};

module.exports = { connectDB, closeDB };
