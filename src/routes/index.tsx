import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  GitBranch,
  ShieldCheck,
  History,
  Rewind,
  Save,
  Keyboard,
  Download,
  Pause,
  Play,
  Maximize,
  Minimize,
} from "lucide-react";
import { Logo } from "@/components/retrace/Logo";
import { downloadExtension } from "@/lib/retrace/extension-download";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Retrace — every tab, every turn, retraced" },
      { name: "description", content: "A Chrome extension and dashboard that records every visit, back and forward as a history tree you can undo, replay and save." },
      { property: "og:title", content: "Retrace — every tab, every turn, retraced" },
      { property: "og:description", content: "History trees, time travel and saved sessions for your browser tabs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const features = [
  { icon: GitBranch, t: "History tree", d: "Going back and visiting somewhere new no longer erases where you were. Every branch is kept." },
  { icon: ShieldCheck, t: "Live consistency", d: "After every action Retrace checks that your history is valid, and shows it." },
  { icon: Rewind, t: "Time travel", d: "Undo, redo or drag the timeline to any moment of your session." },
  { icon: History, t: "Action log & replay", d: "Every visit, back, forward and tab switch, in order. Export it or replay it step by step." },
  { icon: Save, t: "Sessions", d: "Save, restore, import and export whole sessions as a file." },
  { icon: Keyboard, t: "Shortcuts", d: "Back, forward, undo and new tab without touching the mouse." },
];

function Landing() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const videoContainerRef = useRef<HTMLDivElement>(null);
  const fullscreenControlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showFullscreenControls, setShowFullscreenControls] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);

  const revealFullscreenControls = useCallback(() => {
    setShowFullscreenControls(true);
    if (fullscreenControlsTimeoutRef.current !== null) {
      clearTimeout(fullscreenControlsTimeoutRef.current);
    }
    fullscreenControlsTimeoutRef.current = setTimeout(() => {
      setShowFullscreenControls(false);
      fullscreenControlsTimeoutRef.current = null;
    }, 2000);
  }, []);

  useEffect(() => {
    const updateFullscreen = () => {
      const isVideoFullscreen = document.fullscreenElement === videoContainerRef.current;
      setIsFullscreen(isVideoFullscreen);
      if (isVideoFullscreen) {
        revealFullscreenControls();
      } else {
        if (fullscreenControlsTimeoutRef.current !== null) {
          clearTimeout(fullscreenControlsTimeoutRef.current);
          fullscreenControlsTimeoutRef.current = null;
        }
        setShowFullscreenControls(false);
      }
    };

    document.addEventListener("fullscreenchange", updateFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", updateFullscreen);
      if (fullscreenControlsTimeoutRef.current !== null) {
        clearTimeout(fullscreenControlsTimeoutRef.current);
      }
    };
  }, [revealFullscreenControls]);

  const toggleVideo = async () => {
    const video = videoRef.current;
    if (!video) return;

    if (!video.paused && !video.ended) {
      video.pause();
      setIsPlaying(false);
      return;
    }

    video.defaultMuted = false;
    video.muted = false;
    video.volume = 1;
    if (video.ended) video.currentTime = 0;
    setPlayerError(null);

    try {
      await video.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
      setPlayerError("Unable to play the video. Please try again.");
    }
  };

  const toggleFullscreen = async () => {
    const container = videoContainerRef.current;
    if (!container) return;

    try {
      if (document.fullscreenElement === container) {
        await document.exitFullscreen();
      } else {
        await container.requestFullscreen();
      }
      setPlayerError(null);
    } catch {
      setPlayerError("Unable to change full-screen mode. Please try again.");
    }
  };

  const controlsVisibilityClass = isFullscreen
    ? showFullscreenControls
      ? "opacity-100"
      : "opacity-0"
    : "opacity-0 group-hover:opacity-100";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <section className="bg-hero relative overflow-hidden pb-16 text-panel-foreground">
        <nav className="mx-auto flex w-fit items-center gap-6 rounded-b-3xl bg-panel px-5 py-3 sm:gap-10 sm:px-7">
          <Logo />
          <div className="hidden gap-6 text-[13px] font-medium opacity-70 sm:flex">
            <a href="#features">Features</a><a href="#install">Install</a>
          </div>
          <Link to="/app" className="rounded-[10px] bg-background px-4 py-2 text-[13px] font-semibold text-foreground">Open dashboard</Link>
        </nav>

        <div className="mx-auto max-w-5xl px-4 pt-16 text-center sm:pt-24">
          <p className="text-[13px] font-medium uppercase tracking-widest opacity-80">Chrome extension + dashboard</p>
          <h1 className="mt-5 text-[40px] font-bold leading-[1.02] tracking-[-0.035em] sm:text-7xl">
            Every tab, every turn,<br />
            <span className="font-serif text-[46px] font-normal italic tracking-normal sm:text-[82px]">retraced.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed opacity-90">
            Retrace records your browsing as a tree, not a line. Go back, wander off, and still find the way you came.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button onClick={downloadExtension} className="inline-flex items-center gap-2 rounded-2xl bg-panel px-8 py-[18px] text-base font-semibold">
              <Download className="size-4" /> Get the extension
            </button>
            <Link to="/app" className="glass rounded-2xl px-8 py-[18px] text-base font-semibold">Try it in the browser</Link>
          </div>
        </div>

        <div className="glass relative mx-4 mt-14 max-w-5xl rounded-[28px] p-2 sm:mx-auto sm:p-3">
          <div
            ref={videoContainerRef}
            className={`relative overflow-hidden bg-black ${
              isFullscreen
                ? "flex h-screen w-screen items-center justify-center rounded-none"
                : "rounded-[22px]"
            }`}
            onPointerMove={isFullscreen ? revealFullscreenControls : undefined}
            onPointerDown={isFullscreen ? revealFullscreenControls : undefined}
          >
            <video
              ref={videoRef}
              className={
                isFullscreen
                  ? "h-full w-full object-contain"
                  : "block aspect-video w-full object-contain"
              }
              src="/Retrace_30s_voice.mp4"
              poster="/retrace-video-poster.png"
              playsInline
              preload="metadata"
              aria-label="Retrace 30 second product demo"
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => setIsPlaying(false)}
              onError={() => setPlayerError("The demo video could not be loaded.")}
            />
            <div
              className={`group absolute inset-0 flex flex-col items-center justify-center gap-3 ${
                isPlaying ? "" : "bg-black/10"
              }`}
            >
              <button
                type="button"
                onClick={toggleVideo}
                aria-label={isPlaying ? "Pause video" : "Play video with sound"}
                className={`flex items-center justify-center rounded-full shadow-xl transition-all ${controlsVisibilityClass} focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white ${
                  isPlaying
                    ? "size-14 bg-black/60 text-white hover:scale-105"
                    : "size-20 bg-panel text-panel-foreground hover:scale-105"
                }`}
              >
                {isPlaying ? (
                  <Pause className="size-7 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="ml-1 size-9 fill-current" aria-hidden="true" />
                )}
              </button>
              {playerError && (
                <p role="alert" className="rounded-full bg-black/75 px-4 py-2 text-sm text-white">
                  {playerError}
                </p>
              )}
              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? "Exit full screen" : "Enter full screen"}
                className={`absolute bottom-4 right-4 flex size-11 items-center justify-center rounded-full bg-black/60 text-white transition-opacity ${controlsVisibilityClass} focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white`}
              >
                {isFullscreen ? (
                  <Minimize className="size-5" aria-hidden="true" />
                ) : (
                  <Maximize className="size-5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-5xl px-4 py-24">
        <h2 className="text-4xl font-bold tracking-[-0.035em] sm:text-5xl">Browser history that <span className="font-serif font-normal italic">remembers</span> branches.</h2>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.t} className="rounded-[14px] border border-border p-6">
              <f.icon className="size-5 text-brand" />
              <h3 className="mt-4 font-semibold">{f.t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="install" className="mx-auto max-w-5xl px-4 pb-24">
        <div className="rounded-[22px] bg-panel p-8 text-panel-foreground sm:p-12">
          <h2 className="text-3xl font-bold tracking-[-0.035em]">Install in a minute</h2>
          <ol className="mt-6 grid gap-3 text-sm opacity-90 sm:grid-cols-4">
            {["Download and unzip the extension.", "Open chrome://extensions.", "Turn on Developer mode.", "Click Load unpacked and pick the folder."].map((s, i) => (
              <li key={s} className="rounded-[14px] bg-tile p-4"><span className="text-brand font-semibold">{i + 1}.</span> {s}</li>
            ))}
          </ol>
          <p className="mt-6 text-xs opacity-60">Asks only for tabs, history, webNavigation, storage, sidePanel and commands. Works in Chrome, Edge, Brave and Arc.</p>
          <button onClick={downloadExtension} className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-background px-8 py-[18px] font-semibold text-foreground">
            <Download className="size-4" /> Download Retrace
          </button>
        </div>
      </section>
      <footer className="border-t border-border py-8 text-center text-xs text-muted-foreground">Retrace · your trail stays on your device.</footer>
    </div>
  );
}
