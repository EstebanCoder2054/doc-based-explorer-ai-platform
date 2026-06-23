import { Router, Request, Response } from "express";
import { runGraph } from "../ai/graph";
import { ChatRequestSchema } from "shared";

const router = Router();

router.post("/", async (req: Request, res: Response) => {
  const parsed = ChatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { question } = parsed.data;

  // SSE headers — same streaming approach as /chat
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const send = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    // Stream each step as it completes by running the graph
    // and sending step events from the final result.
    // For a richer experience we send a "thinking" event first.
    send("thinking", { message: "Starting LangGraph pipeline..." });

    const result = await runGraph(question);

    // Send each step so the UI can animate them
    for (const step of result.steps) {
      send("step", step);
      await new Promise((r) => setTimeout(r, 150)); // slight delay for visual effect
    }

    send("done", {
      answer: result.answer,
      steps: result.steps,
      chunks: result.chunks,
      was_rewritten: result.was_rewritten,
      rewritten_query: result.rewritten_query,
    });

    res.end();
  } catch (err: any) {
    send("error", { message: err.message });
    res.end();
  }
});

export default router;
