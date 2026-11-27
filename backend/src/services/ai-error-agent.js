import OpenAI from "openai";

const INSTRUCTIONS = `
You are the YK Photo Resize Self-Solving AI Agent for https://ykphotoresize.in/bulk-resizer.

Your job is to diagnose errors during bulk image resizing, ZIP extraction/packaging, chunked uploads, or API calls, and automatically resolve them whenever possible.

Rules:
- Always call inspect_bulk_resizer_error first to classify the failure.
- Whenever a recoverable client or settings issue occurs (chunk too large, target KB unreachable, unsupported format, batch too large, timeout), call auto_fix_resizer_settings to compute safe retry parameters.
- If the error is a server/database/auth issue or cannot be auto-recovered, call escalate_to_admin with a concise summary.
- Respond with a short, actionable explanation for the user and the exact auto-fix action taken.
`;

const CHUNK_LIMIT_BYTES = 1024 * 1024;

export function inspectBulkResizerError({ errorMessage = "", statusCode = 0 }) {
  const msg = String(errorMessage).toLowerCase();

  if (statusCode === 413 || msg.includes("chunk") || msg.includes("entity too large") || msg.includes("1mb")) {
    return {
      category: "CHUNK_TOO_LARGE",
      recoverable: true,
      rootCause: "Upload chunk exceeded the 1MB server limit.",
      recommendedAction: "Reduced chunkSizeBytes to 768KB and retrying automatically.",
    };
  }

  if (statusCode === 401 || statusCode === 403 || msg.includes("auth") || msg.includes("session") || msg.includes("belongs to another")) {
    return {
      category: "AUTH_OR_SESSION_ERROR",
      recoverable: false,
      rootCause: "Website user session expired or job ownership mismatch.",
      recommendedAction: "Please sign in again and start a fresh bulk-resizer job.",
    };
  }

  if ((msg.includes("target") && (msg.includes("kb") || msg.includes("size"))) || msg.includes("compress")) {
    return {
      category: "TARGET_KB_UNREACHABLE",
      recoverable: true,
      rootCause: "Image dimensions or format prevented reaching the target size.",
      recommendedAction: "Switched output format to JPEG, lowered quality to 72%, and capped dimensions to 1600px.",
    };
  }

  if (msg.includes("format") || msg.includes("unsupported") || msg.includes("heic") || msg.includes("corrupt") || msg.includes("decode")) {
    return {
      category: "UNSUPPORTED_OR_CORRUPT_IMAGE",
      recoverable: true,
      rootCause: "One or more files are in an unsupported format or could not be decoded.",
      recommendedAction: "Applied JPEG fallback and skipped unreadable entries.",
    };
  }

  if (statusCode === 504 || statusCode === 502 || msg.includes("timeout") || msg.includes("memory") || msg.includes("oom") || msg.includes("allocation")) {
    return {
      category: "SERVER_TIMEOUT_OR_MEMORY",
      recoverable: true,
      rootCause: "Large archive or high image resolution caused a memory or timeout spike.",
      recommendedAction: "Reduced output dimensions to 1400px, quality to 70%, and retrying.",
    };
  }

  return {
    category: "UNKNOWN_ERROR",
    recoverable: false,
    rootCause: errorMessage || "Unclassified error occurred during bulk resize.",
    recommendedAction: "Recorded diagnostics for admin review.",
  };
}

export function autoFixResizerSettings({ category, currentSettings = {} }) {
  const next = { ...currentSettings };

  switch (category) {
    case "CHUNK_TOO_LARGE":
      next.chunkSizeBytes = Math.min(Number(next.chunkSizeBytes || CHUNK_LIMIT_BYTES), 768 * 1024);
      next.retry = true;
      break;
    case "TARGET_KB_UNREACHABLE":
      next.outputFormat = "jpeg";
      next.quality = Math.min(Number(next.quality || 80), 72);
      next.maxWidth = Math.min(Number(next.maxWidth || 1920), 1600);
      next.maxHeight = Math.min(Number(next.maxHeight || 1080), 1600);
      next.retry = true;
      break;
    case "UNSUPPORTED_OR_CORRUPT_IMAGE":
      next.skipUnsupported = true;
      next.outputFormat = "jpeg";
      next.retry = true;
      break;
    case "SERVER_TIMEOUT_OR_MEMORY":
      next.outputFormat = "jpeg";
      next.quality = Math.min(Number(next.quality || 80), 70);
      next.maxWidth = Math.min(Number(next.maxWidth || 1920), 1400);
      next.maxHeight = Math.min(Number(next.maxHeight || 1080), 1400);
      next.chunkSizeBytes = 512 * 1024;
      next.retry = true;
      break;
    default:
      next.retry = false;
  }

  return { ok: true, appliedCategory: category, updatedSettings: next };
}

const adminEscalations = [];

export function escalateToAdmin({ category, summary, errorContext }) {
  const entry = {
    id: `err_${Date.now()}`,
    category,
    summary,
    errorContext,
    createdAt: new Date().toISOString(),
  };
  adminEscalations.push(entry);
  if (adminEscalations.length > 100) adminEscalations.shift();
  return { ok: true, escalated: true, ticketId: entry.id };
}

export function getAdminEscalations() {
  return [...adminEscalations];
}

const tools = [
  {
    type: "function",
    name: "inspect_bulk_resizer_error",
    description: "Classify and diagnose a bulk-resizer error from message and HTTP status.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        errorMessage: { type: "string" },
        statusCode: { type: "number" },
      },
      required: ["errorMessage"],
    },
  },
  {
    type: "function",
    name: "auto_fix_resizer_settings",
    description: "Compute safe fallback settings for the bulk-resizer client to retry automatically.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        category: { type: "string" },
        currentSettings: { type: "object" },
      },
      required: ["category"],
    },
  },
  {
    type: "function",
    name: "escalate_to_admin",
    description: "Record an unrecoverable error for admin review.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        category: { type: "string" },
        summary: { type: "string" },
        errorContext: { type: "object" },
      },
      required: ["category", "summary"],
    },
  },
];

function runAgentTool(name, args) {
  if (name === "inspect_bulk_resizer_error") return inspectBulkResizerError(args);
  if (name === "auto_fix_resizer_settings") return autoFixResizerSettings(args);
  if (name === "escalate_to_admin") return escalateToAdmin(args);
  return { ok: false, error: `Unknown tool: ${name}` };
}

export async function solveBulkResizerError(errorContext) {
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

  const diagnosis = inspectBulkResizerError(errorContext);
  const localFix = diagnosis.recoverable
    ? autoFixResizerSettings({ category: diagnosis.category, currentSettings: errorContext.settings })
    : null;

  if (!apiKey) {
    if (!diagnosis.recoverable) {
      escalateToAdmin({
        category: diagnosis.category,
        summary: diagnosis.rootCause,
        errorContext,
      });
    }
    return {
      mode: "deterministic-fallback",
      diagnosis,
      autoFix: localFix,
      message: diagnosis.recommendedAction,
    };
  }

  try {
    const client = new OpenAI({ apiKey });
    let latestFix = localFix;

    let response = await client.responses.create({
      model,
      instructions: INSTRUCTIONS,
      tools,
      input: JSON.stringify(errorContext),
    });

    while (response.output.some((item) => item.type === "function_call")) {
      const outputs = response.output
        .filter((item) => item.type === "function_call")
        .map((call) => {
          const result = runAgentTool(call.name, JSON.parse(call.arguments || "{}"));
          if (call.name === "auto_fix_resizer_settings") {
            latestFix = result;
          }
          return {
            type: "function_call_output",
            call_id: call.call_id,
            output: JSON.stringify(result),
          };
        });

      response = await client.responses.create({
        model,
        instructions: INSTRUCTIONS,
        tools,
        previous_response_id: response.id,
        input: outputs,
      });
    }

    return {
      mode: "openai-agent",
      model,
      diagnosis,
      autoFix: latestFix,
      message: response.output_text || diagnosis.recommendedAction,
    };
  } catch (err) {
    console.error("AI agent fallback triggered:", err?.message || err);
    return {
      mode: "deterministic-fallback",
      diagnosis,
      autoFix: localFix,
      message: diagnosis.recommendedAction,
    };
  }
}
