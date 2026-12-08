/* eslint-disable @typescript-eslint/no-explicit-any -- Shaka is loaded from its CDN build and ships no types here. */
import { useEffect, useRef, useState } from "react";
import { STREAM_PROXY, type Stream } from "@/lib/matches";

/** Latest 4.x release of Shaka Player. */
const SHAKA_VERSION = "4.16.59";
const CDN = `https://cdn.jsdelivr.net/npm/shaka-player@${SHAKA_VERSION}/dist`;
const MUX_JS = "https://cdn.jsdelivr.net/npm/mux.js@7.1.0/dist/mux.min.js";

type Shaka = any;
declare global {
  interface Window {
    shaka?: Shaka;
  }
}

let shakaPromise: Promise<Shaka> | null = null;

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src;
    el.async = false;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.appendChild(el);
  });
}

function loadShaka(): Promise<Shaka> {
  if (shakaPromise) return shakaPromise;
  shakaPromise = (async () => {
    if (!document.querySelector(`link[href^="${CDN}/controls.css"]`)) {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = `${CDN}/controls.css`;
      document.head.appendChild(css);
    }
    // mux.js lets Shaka play MPEG-TS HLS on browsers without native support.
    await loadScript(MUX_JS).catch(() => undefined);
    await loadScript(`${CDN}/shaka-player.ui.js`);
    const shaka = window.shaka;
    if (!shaka) throw new Error("Shaka failed to initialise");
    shaka.polyfill.installAll();
    registerFitButton(shaka);
    return shaka;
  })();
  shakaPromise.catch(() => (shakaPromise = null));
  return shakaPromise;
}

const FIT_MODES = ["fit", "fill", "zoom"] as const;

/**
 * Control-bar button that cycles how the picture fills the frame.
 * Mostly useful on phones in landscape, where 16:9 video meets a ~20:9 screen.
 */
function registerFitButton(shaka: Shaka) {
  class FitButton extends shaka.ui.Element {
    constructor(parent: HTMLElement, controls: any) {
      super(parent, controls);
      let index = 0;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "fit-button shaka-tooltip";
      const label = document.createElement("span");
      label.className = "fit-label";
      button.appendChild(label);

      const apply = () => {
        const mode = FIT_MODES[index] ?? "fit";
        const frame = (this as any).video?.closest(".player-frame") as HTMLElement | null;
        frame?.setAttribute("data-fit", mode);
        button.dataset["mode"] = mode;
        label.textContent = mode;
        const tip = `Picture: ${mode} (tap to change)`;
        button.setAttribute("aria-label", tip);
        button.setAttribute("title", tip);
      };

      (this as any).eventManager.listen(button, "click", () => {
        index = (index + 1) % FIT_MODES.length;
        apply();
      });

      parent.appendChild(button);
      apply();
    }
  }

  shaka.ui.Controls.registerElement("fit", {
    create: (root: HTMLElement, controls: any) => new FitButton(root, controls),
  });
}

/* ---------- component ---------- */

type Attempt = { proxy: boolean; swapKeys: boolean };

/** Direct first, then with swapped keys (some feeds list them backwards), then via proxy. */
function attemptsFor(s: Stream): Attempt[] {
  const list: Attempt[] = [{ proxy: false, swapKeys: false }];
  if (s.kid) list.push({ proxy: false, swapKeys: true });
  list.push({ proxy: true, swapKeys: false });
  if (s.kid) list.push({ proxy: true, swapKeys: true });
  return list;
}

export type PlayerState = "loading" | "playing" | "failed";

export function ShakaPlayer({
  stream,
  onStateChange,
}: {
  stream: Stream | null;
  onStateChange?: (s: PlayerState) => void;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const playerRef = useRef<any>(null);
  const headersRef = useRef<{ origin: string; headers: Record<string, string> } | null>(null);
  const [message, setMessage] = useState<string>("Loading player…");
  const stateCb = useRef(onStateChange);
  stateCb.current = onStateChange;

  // Create player + UI once.
  const ready = useRef<Promise<any> | null>(null);
  useEffect(() => {
    let ui: any;
    let player: any;
    let cancelled = false;

    ready.current = loadShaka().then(async (shaka) => {
      if (cancelled || !videoRef.current || !frameRef.current) return null;
      if (!shaka.Player.isBrowserSupported()) throw new Error("unsupported");

      player = new shaka.Player();
      await player.attach(videoRef.current);
      player.getNetworkingEngine().registerRequestFilter((_type: number, req: any) => {
        const h = headersRef.current;
        if (h && String(req.uris[0] ?? "").startsWith(h.origin)) Object.assign(req.headers, h.headers);
      });

      ui = new shaka.ui.Overlay(player, frameRef.current, videoRef.current);
      ui.configure({
        controlPanelElements: [
          "play_pause",
          "mute",
          "volume",
          "time_and_duration",
          "spacer",
          "fit",
          "overflow_menu",
          "fullscreen",
        ],
        overflowMenuButtons: [
          "captions",
          "language",
          "quality",
          "playback_rate",
          "picture_in_picture",
          "statistics",
        ],
        addBigPlayButton: true,
        enableTooltips: true,
        seekBarColors: {
          base: "rgba(255,255,255,0.25)",
          buffered: "rgba(255,255,255,0.45)",
          played: "#ffffff",
        },
        volumeBarColors: { base: "rgba(255,255,255,0.3)", level: "#ffffff" },
      });

      playerRef.current = player;
      return player;
    });

    ready.current.catch(() => {
      setMessage("Your browser can't run the video player. Try Chrome, Edge or Safari.");
      stateCb.current?.("failed");
    });

    return () => {
      cancelled = true;
      playerRef.current = null;
      ui?.destroy();
      player?.destroy();
    };
  }, []);

  // Load whichever stream is selected, falling through attempts on failure.
  useEffect(() => {
    if (!stream) return;
    let stale = false;
    const attempts = attemptsFor(stream);

    const run = async (n: number): Promise<void> => {
      const attempt = attempts[n];
      if (!attempt) {
        setMessage("This stream isn't working right now. Try another one below.");
        stateCb.current?.("failed");
        return;
      }
      setMessage(n === 0 ? "Connecting…" : attempt.proxy ? "Trying a backup route…" : "Reconnecting…");
      stateCb.current?.("loading");

      const url = attempt.proxy ? STREAM_PROXY + encodeURIComponent(stream.url) : stream.url;
      try {
        headersRef.current = stream.headers
          ? { origin: new URL(url).origin, headers: stream.headers }
          : null;
      } catch {
        headersRef.current = null;
      }

      try {
        const player = await ready.current;
        if (stale || !player) return;
        await player.unload();

        const kid = attempt.swapKeys ? stream.key : stream.kid;
        const key = attempt.swapKeys ? stream.kid : stream.key;
        const retry = { maxAttempts: 2, baseDelay: 500, backoffFactor: 2, fuzzFactor: 0.5, timeout: 20000 };

        player.resetConfiguration();
        player.configure({
          drm: kid && key ? { clearKeys: { [kid]: key } } : {},
          manifest: { defaultPresentationDelay: 4, dash: { ignoreMinBufferTime: true }, retryParameters: retry },
          streaming: {
            bufferingGoal: 12,
            rebufferingGoal: 2,
            bufferBehind: 20,
            ignoreTextStreamFailures: true,
            retryParameters: retry,
          },
          abr: { enabled: true },
        });

        const mime = stream.kind === "DASH" ? "application/dash+xml" : "application/x-mpegurl";
        await player.load(url, null, mime);
        if (stale) return;
        setMessage("");
        stateCb.current?.("playing");
        videoRef.current?.play().catch(() => undefined);
      } catch (err: any) {
        if (stale || err?.code === 7000) return; // 7000 = load interrupted by a newer load
        return run(n + 1);
      }
    };

    void run(0);
    return () => {
      stale = true;
    };
  }, [stream]);

  return (
    <div ref={frameRef} className="player-frame" data-fit="fit" data-shaka-player-container>
      <video ref={videoRef} playsInline autoPlay data-shaka-player />
      {stream ? (
        <span className="player-badge eyebrow">
          {stream.kind}
          {stream.kid ? " · DRM" : ""}
        </span>
      ) : null}
      {message ? (
        <div className="player-message">
          <p>{message}</p>
        </div>
      ) : null}
    </div>
  );
}
