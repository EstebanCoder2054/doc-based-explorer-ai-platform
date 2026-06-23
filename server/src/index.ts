import "dotenv/config";
import express from "express";
import cors from "cors";
import chatRouter from "./routes/chat";
import agentRouter from "./routes/agent";
import chunksRouter from "./routes/chunks";
import sourcesRouter from "./routes/sources";
import metricsRouter from "./routes/metrics";

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors({ origin: ["http://localhost:3000", "http://127.0.2.2:3000"] }));
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.use("/chat", chatRouter);
app.use("/agent", agentRouter);
app.use("/chunks", chunksRouter);
app.use("/sources", sourcesRouter);
app.use("/metrics", metricsRouter);

app.listen(PORT, () => {
  console.log(`QIRA API running on http://localhost:${PORT}`);
});

export default app;
