/**
 * Vite middleware: download/install Whisper model for browser (non-Tauri) preview.
 * Does not claim Whisper capture works in the browser — only prepares model files
 * for the native desktop path under AppData.
 */
import {
  cancelDownload,
  downloadModelToStaging,
  installModelFromStaging,
  resolveModelStatus,
  toModelError,
} from "./whisper-model.mjs";

const BASE = "/__askoract/whisper-model";
/** Install waits for an in-flight download (retries + mirrors can take a while). */
const INSTALL_WAIT_ITERATIONS = 2400;

/**
 * @returns {import("vite").Plugin}
 */
export function whisperModelVitePlugin() {
  return {
    name: "askoract-whisper-model",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split("?")[0] ?? "";
        if (!url.startsWith(BASE)) {
          next();
          return;
        }

        const sendJson = (status, body) => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify(body));
        };

        try {
          if (req.method === "GET" && url === `${BASE}/status`) {
            sendJson(200, await resolveModelStatus());
            return;
          }

          if (req.method === "POST" && url === `${BASE}/download`) {
            // Fire-and-forget so the UI can poll /status for progress and the real error.
            void downloadModelToStaging(() => {}).catch(() => {});
            sendJson(202, await resolveModelStatus());
            return;
          }

          if (req.method === "POST" && url === `${BASE}/install`) {
            const before = await resolveModelStatus();
            if (!before.downloaded && before.phase !== "downloading") {
              await downloadModelToStaging(() => {});
            }
            // Wait if a download is still running.
            for (let i = 0; i < INSTALL_WAIT_ITERATIONS; i++) {
              const current = await resolveModelStatus();
              if (current.phase !== "downloading") {
                break;
              }
              await new Promise((r) => setTimeout(r, 500));
            }
            await installModelFromStaging();
            sendJson(200, {
              ...(await resolveModelStatus()),
              runtimeNote:
                "Model files are installed for the native desktop app. Local Whisper capture still needs the Tauri runtime.",
            });
            return;
          }

          if (req.method === "POST" && url === `${BASE}/cancel`) {
            cancelDownload();
            sendJson(200, await resolveModelStatus());
            return;
          }

          sendJson(404, { error: "not_found" });
        } catch (err) {
          // Surface the stable error code + safe detail (never the generic wrapper).
          const failure = toModelError(err, "whisper_model_failed");
          sendJson(500, {
            ...(await resolveModelStatus()),
            phase: "error",
            error: failure.code,
            ...(failure.detail ? { errorDetail: failure.detail } : {}),
          });
        }
      });
    },
  };
}
