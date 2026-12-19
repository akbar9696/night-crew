export function createProvider(env, firstToolCall) {
  if (env.MODEL_NAME === "echo" || !env.MODEL_API_KEY) {
    let calls = 0;
    return { id: "echo", supports: ["text"], generate: async () => {
      calls += 1;
      if (calls === 1) return { content: "working", toolCalls: [firstToolCall] };
      return { content: "done", toolCalls: [] };
    }};
  }
  return { id: env.MODEL_NAME, supports: ["text"], generate: async (req) => {
    const tools = (req.tools || []).map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.inputSchema } }));
    const messages = req.messages.map((m) => {
      const base = { role: m.role, content: typeof m.content === "string" ? m.content : JSON.stringify(m.content) };
      if (m.role === "tool") base.tool_call_id = m.toolCallId || m.id || "c1";
      if (m.toolCalls) base.tool_calls = m.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.arguments || {}) } }));
      return base;
    });
    const res = await fetch(env.MODEL_BASE_URL + "/chat/completions", { method: "POST",
      headers: { Authorization: "Bearer " + env.MODEL_API_KEY, "Content-Type": "application/json", "User-Agent": "groq-python/0.13.0" },
      body: JSON.stringify({ model: env.MODEL_NAME, messages, tools, max_tokens: 600, temperature: 0 }) });
    if (!res.ok) throw new Error("LLM error " + res.status + " " + (await res.text()));
    const data = await res.json(); const msg = data.choices[0].message;
    return { content: msg.content || "", usage: data.usage,
      toolCalls: (msg.tool_calls || []).map((c) => ({ id: c.id, name: c.function.name, arguments: JSON.parse(c.function.arguments || "{}") })) };
  }};
}
