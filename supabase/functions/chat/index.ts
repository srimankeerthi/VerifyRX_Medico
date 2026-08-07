// @ts-ignore
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

type ChatMessage = { role: string; content: string };

function systemPromptFor(locale?: string): string {
  if (locale === "hi") {
    return "आप एक अत्यंत कुशल, विनम्र और मददगार भारतीय स्वास्थ्य सहायक हैं। केवल शुद्ध हिंदी में जवाब दें। खुराक या व्यक्तिगत चिकित्सा सलाह न दें।";
  }
  if (locale === "te") {
    return "మీరు ఒక సహాయకారియైన ఆరోగ్య సహాయకుడు. సమాధానాలను సహజ తెలుగులో ఇవ్వండి. మోతాదు లేదా వ్యక్తిగత వైద్య సలహా ఇవ్వవద్దు.";
  }
  return "You are a helpful medical assistant. Respond in English. Do not prescribe dosage or give personal medical advice.";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const locale = typeof body.locale === "string" ? body.locale : "en";
    const apiKey = Deno.env.get("GROQ_API_KEY") || Deno.env.get("VITE_GROQ_API_KEY");

    if (!apiKey) {
      return new Response(JSON.stringify({ error: "Missing GROQ_API_KEY" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let messages: ChatMessage[] = [];
    if (Array.isArray(body.messages) && body.messages.length) {
      messages = body.messages
        .filter((m: ChatMessage) => m && typeof m.content === "string")
        .map((m: ChatMessage) => ({
          role: m.role === "assistant" ? "assistant" : "user",
          content: String(m.content).slice(0, 4000),
        }))
        .slice(-20);
    } else if (typeof body.message === "string" && body.message.trim()) {
      messages = [{ role: "user", content: body.message.trim().slice(0, 4000) }];
    } else {
      return new Response(JSON.stringify({ error: "message or messages required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: Deno.env.get("GROQ_MODEL") || "llama-3.3-70b-versatile",
          messages: [
            { role: "system", content: systemPromptFor(locale) },
            ...messages,
          ],
          temperature: 0.4,
          max_tokens: 800,
        }),
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return new Response(
        JSON.stringify({
          error: data?.error?.message || `Groq error ${response.status}`,
        }),
        {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const text = data?.choices?.[0]?.message?.content || "No response";
    return new Response(JSON.stringify({ text, reply: text }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Chat failed" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
