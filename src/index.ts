import { Agent } from "@anvia/core";
import { OpenAIClient } from "@anvia/openai";

const client = new OpenAIClient({
  apiKey: process.env.OPENAI_API_KEY!,
  baseUrl: process.env.OPENAI_BASE_URL,
});

const models = await client.listModels();
console.log("Model yang tersedia:");
for (const model of models.data) {
  console.log(model.id, model.ownedBy);
}

const ALLOWED_MODELS = new Set(["gpt-6-luna"]);
const modelId = "gpt-6-luna";

if (!ALLOWED_MODELS.has(modelId)) {
  throw new Error(`Model not allowed: ${modelId}`);
}
if (!models.data.some((model) => model.id === modelId)) {
  throw new Error(`Model tidak tersedia: ${modelId}`);
}

const model = client.completionModel({ modelId, api: "responses" });
console.log("Reasoning options:", model.controls?.reasoningEffort?.options);

const agent = new Agent({ id: "reasoning-demo", model });
const prompt = "Bandingkan kebutuhan bek tengah dan striker untuk Manchester United pada bursa Januari. Jelaskan informasi apa yang harus dicek sebelum menentukan prioritas.";

for (const effort of ["low", "high"] as const) {
  const start = performance.now();
  const result = await agent.generate({
    prompt,
    controls: { reasoningEffort: effort },
  });

  if (result.type !== "response") {
    throw new Error(`Agent tidak menghasilkan jawaban: ${result.type}`);
  }

  console.log(`\nReasoning: ${effort}`);
  console.log("Waktu (ms):", Math.round(performance.now() - start));
  console.log("Token:", result.usage);
  console.log("Jawaban:", result.output);
}
