import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const script = join(root, "scripts", "localJourney.ts");

interface JourneyPayload {
  chatId: string;
  count: number;
  events: { uid: string; title: string; kind: string; startDate: string | null; startTime: string | null }[];
}

function run(mode: "write" | "read", journal: string): JourneyPayload {
  const result = spawnSync(process.execPath, ["--import", "tsx", script, mode], {
    cwd: root,
    env: { ...process.env, GROUP_CHAT_LOCAL_JOURNAL: journal },
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(`${mode} exited ${result.status}\n${result.stdout}\n${result.stderr}`);
  }
  const line = result.stdout.trim().split(/\r?\n/).filter(Boolean).at(-1);
  if (!line) throw new Error(`${mode} printed no JSON\n${result.stderr}`);
  return JSON.parse(line) as JourneyPayload;
}

describe("sample chat persists across a process restart", () => {
  it("writes Rivera events and reads the same content from a new process", () => {
    const journal = join(mkdtempSync(join(tmpdir(), "gcc-journal-")), "chat-journal.json");
    const written = run("write", journal);
    const read = run("read", journal);

    expect(written.count).toBeGreaterThan(0);
    expect(read.chatId).toBe(written.chatId);
    expect(read.events).toEqual(written.events);

    const practice = read.events.find((event) => event.startDate === "2026-10-06" && event.startTime === "17:00:00");
    expect(practice?.kind).toBe("change");
    expect(practice?.title.toLowerCase()).toContain("practice");
  });
});
