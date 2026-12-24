import { createClient } from "jsr:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
  (() => {
    try {
      return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default || "";
    } catch {
      return "";
    }
  })();

const PRIVATE_BUCKET = "console-scripts";
const PUBLIC_BUCKET = "console-scripts-public";
const MAX_SCRIPT_BYTES = 262144;
const FUNCTION_SLUG = "tampermonkey-script";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function validUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function validVersion(value: string) {
  return /^\d+(?:\.\d+){0,3}$/.test(String(value || "").trim());
}

function safeFilename(value: string) {
  return String(value || "script.user.js").replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^\.+/, "") || "script.user.js";
}

function distributionPath(script: { id: string; distribution_token: string }) {
  return script.id + "/" + script.distribution_token + "/script.user.js";
}

function distributionUrl(path: string) {
  return admin.storage.from(PUBLIC_BUCKET).getPublicUrl(path).data.publicUrl;
}

async function ensurePublicBucket() {
  const { data: buckets, error: listError } = await admin.storage.listBuckets();
  if (listError) throw listError;

  const existing = (buckets || []).find((bucket: { id: string }) => bucket.id === PUBLIC_BUCKET);
  if (existing) {
    if (!existing.public) {
      throw new Error("O bucket de distribuição existe, mas não está público. Verifique a configuração do Storage.");
    }
    return;
  }

  const { error: createError } = await admin.storage.createBucket(PUBLIC_BUCKET, {
    public: true,
    fileSizeLimit: MAX_SCRIPT_BYTES,
    allowedMimeTypes: ["text/plain", "text/javascript", "application/javascript"],
  });
  if (createError) {
    // Outra requisição pode ter criado o bucket ao mesmo tempo.
    const { data: refreshed, error: refreshError } = await admin.storage.listBuckets();
    if (refreshError) throw createError;
    const created = (refreshed || []).find((bucket: { id: string; public?: boolean }) => bucket.id === PUBLIC_BUCKET);
    if (!created?.public) throw createError;
  }
}

async function currentMember(req: Request) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token || !token.includes(".")) return null;

  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) return null;

  const { data: member, error: memberError } = await admin
    .from("console_membros")
    .select("papel,ativo")
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (memberError) throw memberError;
  if (!member || !member.ativo) return null;
  return { user: authData.user, member };
}

async function loadScript(id: string) {
  const { data, error } = await admin
    .from("console_scripts")
    .select("id,titulo,versao,arquivo_nome,storage_path,codigo_fonte,distribution_token,publicado,arquivado")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

function withUpdateMetadata(source: string, version: string, updateUrl: string) {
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
  if (closingIndex < 0) throw new Error("Cabeçalho Tampermonkey incompleto.");
  const insertionIndex = nameIndex >= 0 ? nameIndex + 1 : closingIndex;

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

async function sourceFor(script: {
  storage_path: string;
  codigo_fonte: string | null;
}) {
  if (script.storage_path.startsWith("scripts/db/")) {
    return typeof script.codigo_fonte === "string" ? script.codigo_fonte : "";
  }

  const { data, error } = await admin.storage.from(PRIVATE_BUCKET).download(script.storage_path);
  if (error) throw error;
  return await data.text();
}

function containsHardcodedCredential(source: string) {
  const assignment = /(^|[^\\w])[\\w]*(?:senha|password|passwd|pass|pwd|secret|token|api[_-]?key)[\\w]*\\s*[:=]\\s*(["'`])(?=[^"'`\\r\\n]{6,})[^"'`\\r\\n]+\\2/im;
  const credentialLabel = /(?:senha|password)[^\\r\\n]{0,80}(["'`])(?=[^"'`\\r\\n]{6,})[^"'`\\r\\n]+\\1/i;
  const knownToken = /\\b(?:sk_live_|sk_test_|ghp_|github_pat_|xox[baprs]-)[A-Za-z0-9_-]{10,}\\b|(?:^|[^A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{12,}\\.[A-Za-z0-9_-]{12,}\\.[A-Za-z0-9_-]{12,}(?:$|[^A-Za-z0-9_-])/i;
  return assignment.test(source) || credentialLabel.test(source) || knownToken.test(source);
}

async function syncPublishedScript(id: string) {
  const script = await loadScript(id);
  if (!script || !script.distribution_token) throw new Error("Script não encontrado.");

  const path = distributionPath(script);
  if (!script.publicado || script.arquivado) {
    const { data: buckets, error: listError } = await admin.storage.listBuckets();
    if (listError) throw listError;
    if ((buckets || []).some((bucket: { id: string }) => bucket.id === PUBLIC_BUCKET)) {
      const { error: removeError } = await admin.storage.from(PUBLIC_BUCKET).remove([path]);
      if (removeError) throw removeError;
    }
    return { published: false, url: null };
  }

  if (!validVersion(script.versao)) {
    throw new Error("Use uma versão numérica, como 1.0.1, para habilitar atualizações automáticas.");
  }

  const source = await sourceFor(script);
  if (!source || new TextEncoder().encode(source).byteLength > MAX_SCRIPT_BYTES) {
    throw new Error("O conteúdo do script está indisponível ou excede o limite de 256 KB.");
  }
  if (containsHardcodedCredential(source)) {
    throw new Error("Instalação por URL bloqueada: este script contém uma possível credencial fixa. Remova a senha, token ou chave do código e publique uma nova versão. O download manual autenticado continua disponível.");
  }

  const stableUrl = distributionUrl(path);
  const output = withUpdateMetadata(source, script.versao.trim(), stableUrl);
  const bytes = new TextEncoder().encode(output);
  if (bytes.byteLength > MAX_SCRIPT_BYTES) {
    throw new Error("O script com os metadados de atualização excede o limite de 256 KB.");
  }

  await ensurePublicBucket();
  const { error: uploadError } = await admin.storage.from(PUBLIC_BUCKET).upload(
    path,
    new Blob([bytes], { type: "text/plain" }),
    {
      cacheControl: "0",
      contentType: "text/plain",
      upsert: true,
    },
  );
  if (uploadError) throw uploadError;

  return { published: true, url: stableUrl };
}

async function parseBody(req: Request) {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? body as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  try {
    const caller = await currentMember(req);
    if (!caller) return json({ error: "Entre no Console com uma conta ativa." }, 401);

    const body = await parseBody(req);
    if (!body) return json({ error: "Requisição inválida." }, 400);

    const action = String(body.action || "");
    const id = String(body.id || "").trim();
    if (!validUuid(id)) return json({ error: "Script não encontrado." }, 404);

    if (action === "install-link") {
      const result = await syncPublishedScript(id);
      if (!result.published || !result.url) {
        return json({ error: "Este script não está publicado para a equipe." }, 404);
      }
      return json({ ok: true, url: result.url });
    }

    if (action === "sync-one") {
      if (caller.member.papel !== "admin") {
        return json({ error: "Apenas administradores podem atualizar a distribuição." }, 403);
      }
      const result = await syncPublishedScript(id);
      return json({ ok: true, published: result.published, url: result.url });
    }

    return json({ error: "Ação não permitida." }, 400);
  } catch (error) {
    console.error("tampermonkey-script", error);
    return json({
      error: error instanceof Error ? error.message : "Não foi possível disponibilizar este script.",
    }, 500);
  }
});
