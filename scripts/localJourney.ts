/**
 * Smallest durable journey without a Supabase account.
 * write: parse a bundled sample chat, extract events offline, save them.
 * read: load those events from the journal file in a fresh process.
 *
 *   GROUP_CHAT_LOCAL_JOURNAL=<file> npx tsx scripts/localJourney.ts write
 *   GROUP_CHAT_LOCAL_JOURNAL=<file> npx tsx scripts/localJourney.ts read
 */
import { readPersistedEvents } from "../src/lib/chatStore";
import { listStoredChatIds } from "../src/lib/localChatJournal";
import { runPipeline } from "../src/lib/pipeline";
import { SAMPLE_CHATS } from "../src/lib/sampleChats";

interface EventView {
  uid: string;
  title: string;
  kind: string;
  startDate: string | null;
  startTime: string | null;
}

function viewFromPipeline(event: { uid: string | null; title: string; kind: string; startDate: string | null; startTime: string | null }): EventView {
  return {
    uid: event.uid ?? "",
    title: event.title,
    kind: event.kind,
    startDate: event.startDate,
    startTime: event.startTime,
  };
}

function viewFromStored(row: Record<string, unknown>): EventView {
  return {
    uid: String(row.uid ?? ""),
    title: String(row.title ?? ""),
    kind: String(row.kind ?? ""),
    startDate: (row.start_date as string | null) ?? null,
    startTime: (row.start_time as string | null) ?? null,
  };
}

function print(payload: unknown) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

const mode = process.argv[2];
const sample = SAMPLE_CHATS.find((item) => item.id === "rivera");
if (!sample) throw new Error("bundled Rivera sample is missing");

if (mode === "write") {
  const result = await runPipeline({
    chatTitle: sample.name,
    rawChat: sample.raw,
    timezone: sample.timezone,
    mode: "mock",
  });
  const events = result.events.map(viewFromPipeline).sort((a, b) => a.uid.localeCompare(b.uid));
  print({ chatId: result.chatId, offline: Boolean(result.offlineReason), count: events.length, events });
} else if (mode === "read") {
  const ids = listStoredChatIds();
  if (ids.length !== 1) throw new Error(`expected one stored chat, found ${ids.length}`);
  const events = (await readPersistedEvents(ids[0])).map(viewFromStored).sort((a, b) => a.uid.localeCompare(b.uid));
  print({ chatId: ids[0], count: events.length, events });
} else {
  throw new Error("usage: localJourney.ts write|read");
}
