// Supabase Edge Function: secure GIPHY search proxy.
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "Authentication required" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Validate the caller's Supabase session before using the provider key.
  const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: authorization },
  });
  if (!userResponse.ok) {
    return new Response(JSON.stringify({ error: "Invalid session" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let body: { query?: string };
  try { body = await req.json(); } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const query = String(body.query || "").trim().slice(0, 80);
  if (query.length < 2) {
    return new Response(JSON.stringify({ results: [] }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const giphyKey = Deno.env.get("GIPHY_API_KEY");
  if (!giphyKey) {
    return new Response(JSON.stringify({ error: "GIPHY is not configured" }), {
      status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const params = new URLSearchParams({
    api_key: giphyKey, q: query, limit: "24", rating: "g", lang: "fr",
  });
  const providerResponse = await fetch(`https://api.giphy.com/v1/gifs/search?${params}`);
  if (!providerResponse.ok) {
    return new Response(JSON.stringify({ error: "GIF provider request failed" }), {
      status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const payload = await providerResponse.json();
  const results = (payload.data || []).flatMap((gif: any) => {
    const url = gif.images?.original?.url;
    if (!url || !url.startsWith("https://media")) return [];
    return [{ id: gif.id, title: String(gif.title || "GIF").slice(0, 100), url }];
  });

  return new Response(JSON.stringify({ results }), {
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "private, max-age=30" },
  });
});
