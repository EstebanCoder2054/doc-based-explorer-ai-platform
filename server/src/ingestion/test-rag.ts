import "dotenv/config";
import { runRAG } from "../ai/rag";

async function main() {
  const question = "What does Quanta Services do in renewable energy?";
  console.log(`Question: "${question}"\n`);

  const result = await runRAG(question, 3);

  console.log("=== ANSWER ===");
  console.log(result.answer);
  console.log("\n=== TRACE ===");
  console.log(`Embedding:  ${result.trace.embedding.latency_ms}ms`);
  console.log(`Retrieval:  ${result.trace.retrieval.latency_ms}ms (${result.trace.retrieval.chunks.length} chunks)`);
  console.log(`Generation: ${result.trace.generation.latency_ms}ms`);
  console.log(`Tokens:     ${result.trace.generation.input_tokens} in / ${result.trace.generation.output_tokens} out`);
  console.log(`Cost:       $${result.trace.generation.cost_usd.toFixed(6)}`);
  console.log(`Query ID:   ${result.query_id}`);
}

main().catch(console.error);
