// File-backed chat store used when no Supabase project is configured.
// The cloud chat-store edge function stays the path when VITE_SUPABASE_URL is set.
// Each call re-reads the file, so a later process sees the previous process's writes.

// Namespace imports keep the browser build working: Vite stubs Node built-ins there,
// and this module only runs under Node (scripts and tests).
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as pathModule from "node:path";

export interface StoredEvent {
  uid: string;
  title: string;
  kind: string;
  date_phrase?: string | null;
  time_phrase?: string | null;
  start_date?: string | null;
  start_time?: string | null;
  all_day?: boolean;
  location?: string | null;
  status?: string;
  source_message_ids?: string[];
  note?: string | null;
  user_note?: string | null;
  confidence?: number;
  needs_review?: boolean;
}

interface StoredChat {
  title: string;
  timezone: string;
  members: string[];
  feed_slug: string;
  write_token_hash: string;
  messages: unknown[];
  events: StoredEvent[];
}

interface JournalFile {
  chats: Record<string, StoredChat>;
}

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function journalPath(): string {
  const path = process.env.GROUP_CHAT_LOCAL_JOURNAL;
  if (!path || !path.trim()) {
    throw new Error(
      "No Supabase project is configured. Set GROUP_CHAT_LOCAL_JOURNAL to a writable file for the local chat journal."
    );
  }
  return path;
}

function emptyJournal(): JournalFile {
  return { chats: {} };
}

function load(): JournalFile {
  const path = journalPath();
  try {
    const raw = fs.readFileSync(path, "utf8");
    const parsed = JSON.parse(raw) as JournalFile;
    if (!parsed || typeof parsed !== "object" || !parsed.chats || typeof parsed.chats !== "object") {
      throw new Error("local chat journal is not an object with chats");
    }
    return parsed;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return emptyJournal();
    throw err;
  }
}

function save(journal: JournalFile): void {
  const path = journalPath();
  fs.mkdirSync(pathModule.dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(journal), "utf8");
  fs.renameSync(tmp, path);
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function randomToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

function requireChat(journal: JournalFile, body: Record<string, unknown>): StoredChat {
  const chatId = body.chat_id;
  const token = body.write_token;
  if (typeof chatId !== "string" || !UUID_RE.test(chatId)) throw new Error("chat_id must be a uuid");
  if (typeof token !== "string" || !TOKEN_RE.test(token)) throw new Error("Not allowed to change this chat");
  const chat = journal.chats[chatId];
  if (!chat || chat.write_token_hash !== sha256(token)) throw new Error("Not allowed to change this chat");
  return chat;
}

export async function localCall<T>(action: string, payload: Record<string, unknown>): Promise<T> {
  const journal = load();
  if (action === "create_chat") {
    const title = typeof payload.title === "string" && payload.title.trim() ? payload.title.trim().slice(0, 120) : "Pasted chat";
    const timezone = typeof payload.timezone === "string" && payload.timezone.trim() ? payload.timezone.trim() : "UTC";
    const members = Array.isArray(payload.members) ? payload.members.filter((m): m is string => typeof m === "string") : [];
    const chatId = crypto.randomUUID();
    const feedSlug = crypto.randomBytes(16).toString("hex");
    const writeToken = randomToken();
    journal.chats[chatId] = {
      title,
      timezone,
      members,
      feed_slug: feedSlug,
      write_token_hash: sha256(writeToken),
      messages: [],
      events: [],
    };
    save(journal);
    return { chat_id: chatId, feed_slug: feedSlug, write_token: writeToken } as T;
  }

  const chat = requireChat(journal, payload);
  if (action === "save_messages") {
    const rows = payload.messages;
    if (!Array.isArray(rows)) throw new Error("messages must be an array");
    chat.messages.push(...rows);
    save(journal);
    return { ok: true } as T;
  }
  if (action === "update_message_labels" || action === "log_jev_calls") {
    save(journal);
    return { ok: true } as T;
  }
  if (action === "save_events") {
    const rows = payload.events;
    if (!Array.isArray(rows)) throw new Error("events must be an array");
    for (const row of rows) {
      if (!row || typeof row !== "object") throw new Error("event must be an object");
      const event = row as StoredEvent;
      if (typeof event.uid !== "string" || !event.uid) throw new Error("event uid is required");
      if (typeof event.title !== "string" || !event.title.trim()) throw new Error("event title is required");
      const existing = chat.events.findIndex((item) => item.uid === event.uid);
      if (existing >= 0) chat.events[existing] = event;
      else chat.events.push(event);
    }
    save(journal);
    return { ok: true } as T;
  }
  if (action === "update_event") {
    const uid = payload.uid;
    const patch = payload.patch;
    if (typeof uid !== "string" || !uid) throw new Error("uid is required");
    if (!patch || typeof patch !== "object") throw new Error("patch is required");
    const event = chat.events.find((item) => item.uid === uid);
    if (!event) throw new Error("event not found");
    const allowed = patch as Record<string, unknown>;
    if ("status" in allowed && typeof allowed.status === "string") event.status = allowed.status;
    if ("title" in allowed && typeof allowed.title === "string") event.title = allowed.title;
    if ("start_date" in allowed) event.start_date = (allowed.start_date as string | null) ?? null;
    if ("start_time" in allowed) event.start_time = (allowed.start_time as string | null) ?? null;
    if ("all_day" in allowed && typeof allowed.all_day === "boolean") event.all_day = allowed.all_day;
    if ("location" in allowed) event.location = (allowed.location as string | null) ?? null;
    if ("user_note" in allowed) event.user_note = (allowed.user_note as string | null) ?? null;
    save(journal);
    return { ok: true } as T;
  }
  throw new Error(`Unknown local chat action: ${action}`);
}

export function readStoredEvents(chatId: string): StoredEvent[] {
  const journal = load();
  const chat = journal.chats[chatId];
  if (!chat) throw new Error(`No local chat ${chatId}`);
  return chat.events.map((event) => ({ ...event }));
}

export function listStoredChatIds(): string[] {
  return Object.keys(load().chats);
}
