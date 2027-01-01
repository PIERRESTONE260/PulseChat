import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { AccessToken } from "npm:livekit-server-sdk@2.21.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const accessToken = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!accessToken) return json({ error: "Authentification requise." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const livekitUrl = Deno.env.get("LIVEKIT_URL");
    const livekitApiKey = Deno.env.get("LIVEKIT_API_KEY");
    const livekitApiSecret = Deno.env.get("LIVEKIT_API_SECRET");

    if (!supabaseUrl || !supabaseAnonKey) {
      console.error("Configuration Supabase manquante.");
      return json({ error: "Configuration serveur incomplète." }, 503);
    }
    if (!livekitUrl || !livekitApiKey || !livekitApiSecret) {
      return json({ error: "LiveKit n'est pas encore configuré sur le serveur." }, 503);
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userError } = await supabase.auth.getUser(accessToken);
    const user = userData?.user;
    if (userError || !user) return json({ error: "Session invalide ou expirée." }, 401);

    const body = await req.json().catch(() => ({}));
    const callId = typeof body?.callId === "string" ? body.callId : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(callId)) {
      return json({ error: "Identifiant d'appel invalide." }, 400);
    }

    const { data: call, error: callError } = await supabase
      .from("calls")
      .select("id, status")
      .eq("id", callId)
      .maybeSingle();
    if (callError) {
      console.error("Lecture de l'appel impossible:", callError.message);
      return json({ error: "Impossible de vérifier cet appel." }, 500);
    }
    if (!call || !["ringing", "active"].includes(call.status)) {
      return json({ error: "Cet appel n'est pas disponible." }, 404);
    }

    const { data: participant, error: participantError } = await supabase
      .from("call_participants")
      .select("status")
      .eq("call_id", callId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (participantError) {
      console.error("Vérification du participant impossible:", participantError.message);
      return json({ error: "Impossible de vérifier votre autorisation." }, 500);
    }
    if (!participant || participant.status !== "joined") {
      return json({ error: "Vous devez rejoindre cet appel avant de demander un jeton." }, 403);
    }

    const roomName = `pulsechat-${callId}`;
    const token = new AccessToken(livekitApiKey, livekitApiSecret, {
      identity: user.id,
      ttl: "15m",
    });
    token.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    return json({ serverUrl: livekitUrl, token: await token.toJwt(), roomName });
  } catch (error) {
    console.error("Erreur de génération du jeton LiveKit:", error);
    return json({ error: "Impossible de préparer la connexion LiveKit." }, 500);
  }
});
