import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { Type } from "@sinclair/typebox";
import { execSync } from "node:child_process";

/**
 * Pi extension for browsing the web via Plasmate SOM.
 *
 * Registers two tools:
 *   - browse_web: fetch a URL and return structured SOM content
 *   - browse_web_compile: compile local HTML to SOM (no network)
 *
 * The agent gets structured semantic content (4x fewer tokens than raw HTML)
 * with explicit element roles, available actions, and page regions.
 */
export default function (pi: ExtensionAPI) {
  // ── browse_web: fetch a URL via Plasmate ──────────────────────────
  pi.registerTool({
    name: "browse_web",
    label: "Browse Web (SOM)",
    description:
      "Fetch a web page and return its content as structured SOM (Semantic Object Model). " +
      "SOM uses 4x fewer tokens than raw HTML while preserving page structure, element roles, " +
      "and interactive affordances. Use this when you need to read documentation, check a " +
      "reference page, or understand what a website contains.",
    parameters: Type.Object({
      url: Type.String({ description: "The URL to fetch" }),
      extract_text: Type.Optional(
        Type.Boolean({
          description:
            "If true, return extracted text instead of raw SOM JSON. " +
            "Useful when you just need the content, not the structure. Default: false.",
        })
      ),
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, _ctx) {
      const { url, extract_text } = params;

      try {
        // Try SOM Cache API first if configured
        const cacheKey = process.env.PLASMATE_CACHE_API_KEY;
        const cacheBase =
          process.env.PLASMATE_CACHE_URL || "https://cache.plasmate.app";

        let somJson: string;

        if (cacheKey) {
          try {
            const resp = await fetch(
              `${cacheBase}/v1/som?url=${encodeURIComponent(url)}`,
              {
                headers: { Authorization: `Bearer ${cacheKey}` },
                signal: AbortSignal.timeout(15000),
              }
            );
            if (resp.ok) {
              somJson = await resp.text();
            } else {
              throw new Error(`Cache returned ${resp.status}`);
            }
          } catch {
            // Fall back to local CLI
            somJson = execSync(`plasmate fetch "${url}" --format json`, {
              timeout: 30000,
              encoding: "utf-8",
            });
          }
        } else {
          // No cache key, use local CLI
          somJson = execSync(`plasmate fetch "${url}" --format json`, {
            timeout: 30000,
            encoding: "utf-8",
          });
        }

        const som = JSON.parse(somJson);

        if (extract_text) {
          const text = extractText(som);
          return {
            content: [{ type: "text", text }],
            details: {
              url,
              title: som.title || "",
              regions: som.regions?.length || 0,
              html_bytes: som.meta?.html_bytes || 0,
              som_bytes: som.meta?.som_bytes || 0,
            },
          };
        }

        // Return structured SOM with metadata summary
        const meta = som.meta || {};
        const ratio =
          meta.html_bytes && meta.som_bytes
            ? (meta.html_bytes / meta.som_bytes).toFixed(1)
            : "?";
        const summary = `Page: ${som.title || url}\nRegions: ${som.regions?.length || 0} | Elements: ${meta.element_count || 0} | Interactive: ${meta.interactive_count || 0}\nCompression: ${ratio}x (${meta.html_bytes || 0} HTML bytes -> ${meta.som_bytes || 0} SOM bytes)`;

        return {
          content: [
            { type: "text", text: summary + "\n\n" + somJson },
          ],
          details: {
            url,
            title: som.title || "",
            compression: ratio + "x",
          },
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          content: [
            {
              type: "text",
              text: `Failed to fetch ${url}: ${msg.slice(0, 200)}`,
            },
          ],
          details: { error: true },
        };
      }
    },
  });

  // ── browse_web_compile: compile local HTML to SOM ─────────────────
  pi.registerTool({
    name: "browse_web_compile",
    label: "Compile HTML to SOM",
    description:
      "Compile a local HTML file to SOM without any network requests. " +
      "Use when you have HTML content on disk and want structured semantic output.",
    parameters: Type.Object({
      file: Type.String({ description: "Path to the HTML file" }),
      url: Type.Optional(
        Type.String({
          description:
            "Page URL for stable ID generation (metadata only, no fetch). Default: https://localhost",
        })
      ),
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, _ctx) {
      const { file, url } = params;
      const pageUrl = url || "https://localhost";

      try {
        const somJson = execSync(
          `plasmate compile --file "${file}" --url "${pageUrl}"`,
          {
            timeout: 15000,
            encoding: "utf-8",
          }
        );

        const som = JSON.parse(somJson);
        const meta = som.meta || {};
        const ratio =
          meta.html_bytes && meta.som_bytes
            ? (meta.html_bytes / meta.som_bytes).toFixed(1)
            : "?";

        return {
          content: [{ type: "text", text: somJson }],
          details: {
            file,
            title: som.title || "",
            compression: ratio + "x",
            elements: meta.element_count || 0,
          },
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          content: [
            {
              type: "text",
              text: `Failed to compile ${file}: ${msg.slice(0, 200)}`,
            },
          ],
          details: { error: true },
        };
      }
    },
  });

  // ── /plasmate command ─────────────────────────────────────────────
  pi.registerCommand("plasmate", {
    description: "Show Plasmate extension status and configuration",
    handler: async (_args, ctx) => {
      const cacheKey = process.env.PLASMATE_CACHE_API_KEY;
      const cacheUrl =
        process.env.PLASMATE_CACHE_URL || "https://cache.plasmate.app";

      let cliVersion = "not found";
      try {
        cliVersion = execSync("plasmate --version", {
          encoding: "utf-8",
          timeout: 5000,
        }).trim();
      } catch {}

      const lines = [
        `Plasmate CLI: ${cliVersion}`,
        `SOM Cache API: ${cacheKey ? `configured (${cacheUrl})` : "not configured (using local CLI)"}`,
        "",
        "Tools: browse_web, browse_web_compile",
        "",
        "Set PLASMATE_CACHE_API_KEY for faster cached lookups.",
        "Docs: https://docs.plasmate.app",
      ];

      ctx.ui.notify(lines.join("\n"), "info");
    },
  });
}

// ── Helpers ───────────────────────────────────────────────────────────

interface SomElement {
  role?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  children?: SomElement[];
}

interface SomRegion {
  role?: string;
  label?: string;
  elements?: SomElement[];
}

interface SomDocument {
  title?: string;
  regions?: SomRegion[];
  meta?: Record<string, number>;
}

function extractText(som: SomDocument): string {
  const parts: string[] = [];

  if (som.title) {
    parts.push(`# ${som.title}\n`);
  }

  for (const region of som.regions || []) {
    if (region.role === "footer") continue;

    for (const el of region.elements || []) {
      appendElementText(el, parts);
    }
  }

  return parts.join("\n");
}

function appendElementText(el: SomElement, parts: string[]): void {
  const text = el.text?.trim();
  if (!text) return;

  const role = el.role || "paragraph";

  if (role === "heading") {
    const level = (el.attrs?.level as number) || 2;
    parts.push(`${"#".repeat(level)} ${text}`);
  } else if (role === "link") {
    const href = el.attrs?.href || "";
    parts.push(`[${text}](${href})`);
  } else if (role === "list") {
    const items = (el.attrs?.items as Array<{ text?: string }>) || [];
    for (const item of items) {
      if (item.text) parts.push(`  * ${item.text}`);
    }
  } else if (role === "table") {
    const headers = (el.attrs?.headers as string[]) || [];
    const rows = (el.attrs?.rows as string[][]) || [];
    if (headers.length) {
      parts.push(headers.join(" | "));
      parts.push(headers.map(() => "---").join(" | "));
    }
    for (const row of rows.slice(0, 20)) {
      parts.push(row.join(" | "));
    }
  } else {
    parts.push(text);
  }

  if (el.children) {
    for (const child of el.children) {
      appendElementText(child, parts);
    }
  }
}
