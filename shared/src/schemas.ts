import { z } from "zod";

export const ChatRequestSchema = z.object({
  question: z.string().min(1).max(1000),
  top_k: z.number().int().min(1).max(10).default(5),
});

export const ChunkQuerySchema = z.object({
  query_id: z.string().uuid().optional(),
  limit: z.number().int().min(1).max(50).default(10),
});

export type ChatRequest = z.infer<typeof ChatRequestSchema>;
export type ChunkQuery = z.infer<typeof ChunkQuerySchema>;
