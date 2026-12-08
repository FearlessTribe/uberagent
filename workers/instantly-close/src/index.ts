import { checkCloseSignature, checkInstantlySecret } from "./auth";
import { runBlocklistCron } from "./handlers/blocklistCron";
import { handleCloseNote } from "./handlers/closeNote";
import { handleInstantlyEvent } from "./handlers/instantlyEvents";
import type { CloseNoteEvent, Env, InstantlyWebhookPayload } from "./types";

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/") {
      return json({
        service: "instantly-close",
        endpoints: ["POST /instantly", "POST /close", "GET /health"],
        blocklistCron: env.BLOCKLIST_CRON,
      });
    }

    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true });
    }

    if (request.method === "POST" && url.pathname === "/instantly") {
      if (!checkInstantlySecret(request, env)) {
        return json({ error: "unauthorized" }, 401);
      }
      if (!env.CLOSE_API_KEY) {
        return json({ error: "CLOSE_API_KEY missing" }, 500);
      }

      let payload: InstantlyWebhookPayload;
      try {
        payload = (await request.json()) as InstantlyWebhookPayload;
      } catch {
        return json({ error: "invalid json" }, 400);
      }

      try {
        const result = await handleInstantlyEvent(env, payload);
        return json(result);
      } catch (err) {
        console.error("handleInstantlyEvent", err);
        return json(
          { error: err instanceof Error ? err.message : String(err) },
          500
        );
      }
    }

    if (request.method === "POST" && url.pathname === "/close") {
      const rawBody = await request.text();
      const okSig = await checkCloseSignature(request, env, rawBody);
      if (!okSig) {
        return json({ error: "unauthorized" }, 401);
      }
      if (!env.CLOSE_API_KEY) {
        return json({ error: "CLOSE_API_KEY missing" }, 500);
      }

      let body: CloseNoteEvent;
      try {
        body = JSON.parse(rawBody) as CloseNoteEvent;
      } catch {
        return json({ error: "invalid json" }, 400);
      }

      try {
        const result = await handleCloseNote(env, body);
        return json(result);
      } catch (err) {
        console.error("handleCloseNote", err);
        return json(
          { error: err instanceof Error ? err.message : String(err) },
          500
        );
      }
    }

    // Manual cron trigger for cutover testing (protected by WEBHOOK_SECRET)
    if (request.method === "POST" && url.pathname === "/cron/blocklist") {
      if (!checkInstantlySecret(request, env)) {
        return json({ error: "unauthorized" }, 401);
      }
      if (env.BLOCKLIST_CRON !== "on" && url.searchParams.get("force") !== "1") {
        return json({
          ok: false,
          reason: "BLOCKLIST_CRON=off (pass ?force=1 to run once)",
        });
      }
      try {
        const result = await runBlocklistCron(env);
        return json({ ok: true, ...result });
      } catch (err) {
        console.error("runBlocklistCron", err);
        return json(
          { error: err instanceof Error ? err.message : String(err) },
          500
        );
      }
    }

    return json({ error: "not found" }, 404);
  },

  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext
  ): Promise<void> {
    if (env.BLOCKLIST_CRON !== "on") {
      console.log("blocklist cron skipped (BLOCKLIST_CRON!=on)");
      return;
    }
    ctx.waitUntil(
      runBlocklistCron(env)
        .then((r) => console.log("blocklist cron done", r))
        .catch((err) => console.error("blocklist cron failed", err))
    );
  },
};
