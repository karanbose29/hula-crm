import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { GoogleCalendarEvent } from "./googleCalendarSchemas";

export interface FakeCalendarServer {
  url: string;
  accessToken: string;
  seed(event: GoogleCalendarEvent): void;
  failNext(status: number): void;
  setRawBody(body: unknown): void;
  requests(): URL[];
  close(): Promise<void>;
}

const EVENTS_PATH = "/calendars/primary/events";

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

function startOf(e: GoogleCalendarEvent): number {
  const v = e.start?.dateTime ?? e.start?.date;
  return v === undefined ? 0 : Date.parse(v);
}

function inWindow(e: GoogleCalendarEvent, q: URLSearchParams): boolean {
  const min = q.get("timeMin");
  const max = q.get("timeMax");
  const updatedMin = q.get("updatedMin");
  if (min !== null && startOf(e) < Date.parse(min)) return false;
  if (max !== null && startOf(e) >= Date.parse(max)) return false;
  if (updatedMin !== null && Date.parse(e.updated) < Date.parse(updatedMin)) return false;
  return true;
}

export async function startFakeCalendarServer(
  opts: { pageSize?: number } = {},
): Promise<FakeCalendarServer> {
  const pageSize = opts.pageSize ?? 2;
  const accessToken = "fake-access-token";
  const events = new Map<string, GoogleCalendarEvent>();
  const seen: URL[] = [];
  let failStatus: number | null = null;
  let rawBody: unknown;

  const handle = (req: IncomingMessage, res: ServerResponse): void => {
    const url = new URL(req.url ?? "/", "http://fake");
    seen.push(url);
    if (req.headers.authorization !== `Bearer ${accessToken}`) {
      send(res, 401, { error: { code: 401 } });
      return;
    }
    if (failStatus !== null) {
      const status = failStatus;
      failStatus = null;
      send(res, status, { error: { code: status } });
      return;
    }
    if (rawBody !== undefined) {
      send(res, 200, rawBody);
      return;
    }
    if (req.method !== "GET" || url.pathname !== EVENTS_PATH) {
      send(res, 404, { error: { code: 404 } });
      return;
    }
    const matching = [...events.values()].filter((e) => inWindow(e, url.searchParams));
    const from = Number(url.searchParams.get("pageToken") ?? "0");
    const page = matching.slice(from, from + pageSize);
    const next = from + pageSize < matching.length ? String(from + pageSize) : undefined;
    send(res, 200, { items: page, ...(next === undefined ? {} : { nextPageToken: next }) });
  };

  const server = createServer(handle);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    accessToken,
    seed: (e) => events.set(e.id, e),
    failNext: (status) => {
      failStatus = status;
    },
    setRawBody: (body) => {
      rawBody = body;
    },
    requests: () => [...seen],
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
