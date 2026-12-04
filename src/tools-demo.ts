import { Agent, createTool } from "@anvia/core";
import { OpenAIClient } from "@anvia/openai";
import { LensClient } from "@anvia/lens";
import { z } from "zod";
import { createInterface } from "node:readline/promises";

// Snapshot riset 4 Desember 2026. Rumor bukan konfirmasi transfer.
const players = [
  { name: "Calvin Bassey", club: "Fulham", position: "bek tengah", report: "Sky Sports melaporkan MU memantau Bassey.", source: "https://www.skysports.com/football/news/13613260/man-utd-transfer-news-calvin-bassey-and-jarrad-branthwaite-among-targets-with-mauricio-pochettino-set-to-be-backed-in-january" },
  { name: "Jarrad Branthwaite", club: "Everton", position: "bek tengah", report: "Sky Sports melaporkan MU memantau Branthwaite.", source: "https://www.skysports.com/football/news/13613260/man-utd-transfer-news-calvin-bassey-and-jarrad-branthwaite-among-targets-with-mauricio-pochettino-set-to-be-backed-in-january" },
  { name: "Roberto Fernández", club: "Espanyol", position: "striker", report: "FootballTransfers melaporkan MU mempertimbangkan Fernández.", source: "https://www.footballtransfers.com/en/transfer-news/uk-premier-league/2026/12/man-utd-new-striker-transfer-target-january-release-clause-revealed-roberto-fernandez" },
];

let active = 0;
let maxActive = 0;
let calls = 0;
let firstLookup = 0;
let lookupMs = 0;
const shortlist: string[] = [];

const findPlayers = createTool({
  name: "find_players",
  description: "Find candidates in the local research snapshot by position or all players.",
  inputSchema: z.object({ position: z.string().describe("Position or 'all'") }),
  handler: async ({ position }) => players
    .filter((player) => position.toLowerCase() === "all" || player.position.toLowerCase().includes(position.toLowerCase()))
    .map(({ name, club, position }) => ({ name, club, position })),
});

const playerReport = createTool({
  name: "player_report",
  description: "Get the sourced research report for exactly one named candidate.",
  inputSchema: z.object({ name: z.string().describe("Full player name") }),
  handler: async ({ name }) => {
    if (calls === 0) firstLookup = performance.now();
    calls++;
    active++;
    maxActive = Math.max(maxActive, active);
    await Bun.sleep(500); // Simulasi latency lookup untuk benchmark.
    const result = players.find((player) => player.name.toLowerCase() === name.toLowerCase());
    active--;
    lookupMs = Math.round(performance.now() - firstLookup);
    return result ?? { error: "Pemain tidak ditemukan di snapshot" };
  },
});

const addShortlist = createTool({
  name: "add_shortlist",
  description: "Add a candidate to an in-memory shortlist after human approval; does not make a real offer.",
  inputSchema: z.object({ name: z.string() }),
  requiresApproval: true,
  handler: async ({ name }) => {
    const player = players.find((item) => item.name.toLowerCase() === name.toLowerCase());
    if (!player) return { error: "Pemain tidak ada di snapshot" };
    if (!shortlist.includes(player.name)) shortlist.push(player.name);
    return { shortlist, message: "Shortlist simulasi diperbarui" };
  },
});

const client = new OpenAIClient({ apiKey: process.env.OPENAI_API_KEY!, baseUrl: process.env.OPENAI_BASE_URL });
const modelId = "gpt-6-luna";
const allowedModels = new Set(["gpt-6-luna"]);
if (!allowedModels.has(modelId)) throw new Error(`Model not allowed: ${modelId}`);
const model = client.completionModel({ modelId, api: "responses" });
const lens = new LensClient({ optional: true });
const agent = new Agent({
  id: "mu-transfer-agent",
  model,
  instructions: "Jawab dalam bahasa Indonesia berdasarkan tool. Data adalah snapshot laporan media, bukan transfer resmi. Jangan mengarang harga, statistik, atau kepastian transfer. Hanya ubah shortlist jika diminta.",
  tools: [findPlayers, playerReport, addShortlist],
  maxTurns: 5,
  observability: { observers: { lens: lens.observer({ captureMode: "safe" }) }, primaryTrace: "lens" },
});
const trace = { name: "mu-transfer", sessionId: `cli-${crypto.randomUUID()}`, tags: ["assignment-2", "transfer"], version: "v1", metadata: { channel: "cli" } };

try {
  if (process.argv[2] === "benchmark") {
    for (const concurrency of [1, 3]) {
      active = 0; maxActive = 0; calls = 0; lookupMs = 0;
      const batches: number[] = [];
      const start = performance.now();
      const result = await agent.generate({
        prompt: "Call player_report exactly once for each of Calvin Bassey, Jarrad Branthwaite, and Roberto Fernández in the same turn. Summarize each report.",
        toolConcurrency: concurrency,
        trace,
        lifecycle: { onStepFinish: (event) => { batches.push(event.response.choice.filter((part) => part.type === "tool-call").length); } },
      });
      console.log({ concurrency, totalMs: Math.round(performance.now() - start), lookupMs, calls, maxActive, valid: result.type === "response" && calls === 3 && batches.includes(3) });
    }
  } else {
    const prompt = process.argv.slice(2).join(" ") || "Cari semua kandidat, lalu jelaskan laporan Calvin Bassey.";
    let result = await agent.generate({ prompt, trace });
    while (result.type === "interaction" && result.interaction.type === "tool-approval") {
      console.log("Perlu approval:", result.interaction.toolName, result.interaction.input);
      const terminal = createInterface({ input: process.stdin, output: process.stdout });
      const answer = await terminal.question("Setujui? (y/n): ");
      terminal.close();
      result = await agent.generate({ continuation: result.continuation, response: { type: "tool-approval", approved: answer.trim().toLowerCase() === "y" }, trace });
    }
    if (result.type === "response") {
      console.log(result.output);
      const traceId = result.trace?.traceId;
      console.log("traceId:", traceId ?? "Lens tidak aktif");
      if (traceId) await lens.score({ traceId, name: "completed-response", value: 1, dataType: "BOOLEAN" });
    } else console.log("Agent berhenti:", result.type);
  }
  await lens.flush();
} finally {
  await lens.close();
}
