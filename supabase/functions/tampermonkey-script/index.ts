import { createClient } from "jsr:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SECRET_KEYS = (() => {
  try {
    return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
  } catch {
    return {};
  }
})();
const SERVICE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
  SECRET_KEYS.default ||
  Deno.env.get("SUPABASE_SECRET_KEY") ||
  "";

const MAX_SCRIPT_BYTES = 262144;
const FUNCTION_SLUG = "tampermonkey-script";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
};

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function plain(message: string, status: number, extraHeaders: Record<string, string> = {}) {
  return new Response(message, {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

function safeFilename(value: string) {
  return String(value || "script.user.js").replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^\.+/, "") || "script.user.js";
}

function validVersion(value: string) {
  return /^\d+(?:\.\d+){0,3}$/.test(String(value || "").trim());
}

function injectUpdateMetadata(source: string, version: string, updateUrl: string) {
  const headerMatch = source.match(/\/\/\s*==UserScript==[\s\S]*?\/\/\s*==\/UserScript==/);
  if (!headerMatch || headerMatch.index == null) {
    throw new Error("O arquivo publicado não contém um cabeçalho Tampermonkey válido.");
  }

  const newline = headerMatch[0].includes("\r\n") ? "\r\n" : "\n";
  const lines = headerMatch[0].split(/\r?\n/).filter((line) =>
    !/^\s*\/\/\s*@(version|updateURL|downloadURL)\b/i.test(line)
  );
  const nameIndex = lines.findIndex((line) => /^\s*\/\/\s*@name\b/i.test(line));
  const closingIndex = lines.findIndex((line) => /^\s*\/\/\s*==\/UserScript==/.test(line));
  const insertionIndex = nameIndex >= 0 ? nameIndex + 1 : Math.max(1, closingIndex);

  lines.splice(
    insertionIndex,
    0,
    "// @version      " + version,
    "// @updateURL    " + updateUrl,
    "// @downloadURL  " + updateUrl,
  );

  const rebuiltHeader = lines.join(newline);
  return source.slice(0, headerMatch.index) +
    rebuiltHeader +
    source.slice(headerMatch.index + headerMatch[0].length);
}

async function getPublishedScript(id: string, token: string) {
  const { data, error } = await admin
    .from("console_scripts")
    .select("id,titulo,versao,arquivo_nome,storage_path,codigo_fonte,distribution_token,publicado,arquivado,atualizado_em")
    .eq("id", id)
    .eq("distribution_token", token)
    .eq("publicado", true)
    .eq("arquivado", false)
    .maybeSingle();

  if (error) throw error;
  return data;
}

async function createInstallLink(req: Request) {
  const authHeader = req.headers.get("Authorization") || "";
  const userToken = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!userToken) return json({ error: "Entre no Console para instalar este script." }, 401);

  const { data: authData, error: authError } = await admin.auth.getUser(userToken);
  if (authError || !authData.user) return json({ error: "Sua sessão expirou. Entre novamente no Console." }, 401);

  const { data: member, error: memberError } = await admin
    .from("console_membros")
    .select("ativo")
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (memberError) throw memberError;
  if (!member || !member.ativo) return json({ error: "Apenas membros ativos podem instalar scripts." }, 403);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Requisição inválida." }, 400);
  }
  if (body.action !== "install-link") {
    return json({ error: "Ação não permitida." }, 400);
  }

  const id = String(body.id || "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return json({ error: "Script não encontrado." }, 404);
  }

  const { data: script, error: scriptError } = await admin
    .from("console_scripts")
    .select("id,arquivo_nome,distribution_token")
    .eq("id", id)
    .eq("publicado", true)
    .eq("arquivado", false)
    .maybeSingle();

  if (scriptError) throw scriptError;
  if (!script || !script.distribution_token) return json({ error: "Este script não está disponível para instalação." }, 404);

  const endpoint = SUPABASE_URL.replace(/\/+$/, "") + "/functions/v1/" + FUNCTION_SLUG +
    "/" + encodeURIComponent(id) + "/script.user.js?token=" + encodeURIComponent(script.distribution_token);

  return json({ url: endpoint });
}

async function serveScript(req: Request, id: string, token: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token)) {
    return plain("Script não encontrado.", 404);
  }

  const script = await getPublishedScript(id, token);
  if (!script) return plain("Script não encontrado ou não publicado.", 404);
  if (!validVersion(script.versao)) return plain("A versão deste script precisa ser numérica para permitir atualizações automáticas.", 422);

  let source = "";
  if (script.storage_path.startsWith("scripts/db/")) {
    source = typeof script.codigo_fonte === "string" ? script.codigo_fonte : "";
  } else {
    const { data, error } = await admin.storage.from("console-scripts").download(script.storage_path);
    if (error) throw error;
    source = await data.text();
  }

  if (!source || new TextEncoder().encode(source).byteLength > MAX_SCRIPT_BYTES) {
    return plain("O conteúdo deste script não está disponível ou excede o limite permitido.", 422);
  }

  const stableUrl = SUPABASE_URL.replace(/\/+$/, "") + "/functions/v1/" + FUNCTION_SLUG +
    "/" + encodeURIComponent(id) + "/script.user.js?token=" + encodeURIComponent(token);

  let output: string;
  try {
    output = injectUpdateMetadata(source, script.versao.trim(), stableUrl);
  } catch (error) {
    return plain(error instanceof Error ? error.message : "Não foi possível preparar o script.", 422);
  }

  const filename = safeFilename(script.arquivo_nome);
  const updatedAt = script.atualizado_em ? new Date(script.atualizado_em).toUTCString() : new Date().toUTCString();
  const headers = {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Disposition": "inline; filename=\"" + filename + "\"",
    "Cache-Control": "no-store, max-age=0, must-revalidate",
    "X-Content-Type-Options": "nosniff",
    "Last-Modified": updatedAt,
    "ETag": "\"" + id + "-" + script.versao + "\"",
  };

  return new Response(req.method === "HEAD" ? null : output, {
    status: 200,
    headers: { ...corsHeaders, ...headers },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const url = new URL(req.url);
  const segments = url.pathname.split("/").filter(Boolean);
  const functionIndex = segments.lastIndexOf(FUNCTION_SLUG);
  if (functionIndex < 0) return plain("Rota não encontrada.", 404);

  const route = segments.slice(functionIndex + 1);

  try {
    // supabase.functions.invoke('tampermonkey-script') envia POST para a raiz da função.
    if (req.method === "POST" && route.length === 0) {
      return await createInstallLink(req);
    }

    if ((req.method === "GET" || req.method === "HEAD") && route.length === 2 && route[1] === "script.user.js") {
      const id = route[0];
      const token = url.searchParams.get("token") || "";
      return await serveScript(req, id, token);
    }

    return plain("Método ou rota não permitidos.", 404);
  } catch (error) {
    console.error("tampermonkey-script", error);
    return plain("Não foi possível disponibilizar este script.", 500);
  }
});
