import mongoose from "mongoose";
import { createApp } from "#app";
import { loadConfig } from "#config";

async function start() {
  const config = loadConfig();

  if (config.mongodbUri) {
    await mongoose.connect(config.mongodbUri);
    console.log("Connected to MongoDB");
  } else {
    console.warn("MONGODB_URI is not set — /health works, but auth/chat routes require MongoDB.");
  }

  const app = createApp({ config });
  const server = app.listen(config.port, () => {
    console.log(`${config.appName} backend listening on http://localhost:${config.port}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully…`);
    server.close(async () => {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

start().catch((err) => {
  console.error("Failed to start backend:", err);
  process.exit(1);
});
