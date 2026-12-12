// Supabase Edge Function: dispatch Web Push after a messages INSERT webhook.
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, PUSH_WEBHOOK_SECRET,
// VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
import webpush from "npm:web-push@3.6.7";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const expected = Deno.env.get("PUSH_WEBHOOK_SECRET");
  if (!expected || req.headers.get("x-webhook-secret") !== expected) return json({ error: "Unauthorized" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const privateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  const subject = Deno.env.get("VAPID_SUBJECT");
  if (!url || !key || !publicKey || !privateKey || !subject) return json({ error: "Push secrets missing" }, 503);

  let payload: any;
  try { payload = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
  const message = payload?.record;
  if (!message?.id || !message?.conversation_id || !message?.sender_id) return json({ error: "Expected messages INSERT record" }, 400);
  if (message.deleted_for_everyone) return json({ sent: 0 });

  const headers = { apikey: key, Authorization: "Bearer " + key };
  const get = async (path: string) => {
    const response = await fetch(url + "/rest/v1/" + path, { headers });
    if (!response.ok) {\n      const details = await response.text();\n      console.error("Supabase REST query failed:", response.status, path, details);\n      throw new Error("Supabase REST error " + response.status + " on " + path + ": " + details);\n    }
    return await response.json();
  };

  try {
    const convId = encodeURIComponent(message.conversation_id);
    const senderId = encodeURIComponent(message.sender_id);
    const [members, convs, senders] = await Promise.all([
      get("conversation_members?select=user_id&conversation_id=eq." + convId + "&user_id=neq." + senderId),
      get("conversations?select=title,is_group&id=eq." + convId + "&limit=1"),
      get("profiles?select=full_name&id=eq." + senderId + "&limit=1")
    ]);
    const ids = [...new Set((members || []).map((m: any) => m.user_id).filter(Boolean))];
    if (!ids.length) return json({ sent: 0 });
    const subscriptions = await get("push_subscriptions?select=id,endpoint,subscription&enabled=eq.true&user_id=in.(" + ids.join(",") + ")");
    const conv = convs?.[0] || {};
    const sender = senders?.[0]?.full_name || "Nouveau message";
    const title = conv.is_group && conv.title ? conv.title : sender;
    const type = message.type;
    const body = type === "audio" ? "Message vocal" :
      ["image", "gif"].includes(type) ? "Photo" :
      type === "video" ? "Vidéo" :
      ["file", "document"].includes(type) ? "Fichier reçu" :
      "Vous avez reçu un nouveau message.";

    webpush.setVapidDetails(subject, publicKey, privateKey);
    let sent = 0;
    const stale: string[] = [];
    await Promise.all((subscriptions || []).map(async (row: any) => {
      try {
        await webpush.sendNotification(row.subscription, JSON.stringify({
          title, body, conversationId: message.conversation_id,
          tag: "pulsechat-" + message.conversation_id, url: "./"
        }));
        sent++;
      } catch (error: any) {
        if (error?.statusCode === 404 || error?.statusCode === 410) stale.push(row.endpoint);
        else console.error("Web Push delivery error:", error?.statusCode || error);
      }
    }));
    if (stale.length) {
      const params = stale.map((endpoint) => "endpoint.eq." + encodeURIComponent(endpoint)).join(",");
      await fetch(url + "/rest/v1/push_subscriptions?or=(" + params + ")", {
        method: "DELETE", headers: { ...headers, Prefer: "return=minimal" }
      });
    }
    return json({ sent, stale: stale.length });
  } catch (error) {
    console.error("Push dispatch failed:", error);
    return json({ error: "Push dispatch failed" }, 500);
  }
});
