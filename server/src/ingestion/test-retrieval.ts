import "dotenv/config";
import { retrieve } from "../ai/retriever";

async function main() {
  const question = "What services does Quanta provide for electric power?";
  console.log(`Question: "${question}"\n`);

  const result = await retrieve(question, 3);

  console.log(`Retrieved ${result.chunks.length} chunks in ${result.latency_ms}ms\n`);

  result.chunks.forEach((chunk, i) => {
    console.log(`--- Chunk ${i + 1} ---`);
    console.log(`Source: ${chunk.document?.title} (${chunk.document?.category})`);
    console.log(`Score:  ${(chunk.similarity_score * 100).toFixed(1)}%`);
    console.log(`Text:   ${chunk.chunk_text.slice(0, 200)}...`);
    console.log();
  });
}

main().catch(console.error);
