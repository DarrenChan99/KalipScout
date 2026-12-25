export type YTPlayer = { getCurrentTime(): number; getPlayerState(): number; seekTo(t: number, allow: boolean): void; playVideo(): void; pauseVideo(): void; destroy(): void };
declare global { interface Window { YT?: { Player: new (el: HTMLElement, o: object) => YTPlayer }; onYouTubeIframeAPIReady?: () => void } }
export function loadYT(): Promise<NonNullable<Window["YT"]>> {
  return new Promise((ok) => {
    if (window.YT?.Player) return ok(window.YT);
    window.onYouTubeIframeAPIReady = () => ok(window.YT!);
    if (!document.querySelector("script[data-yt]")) {
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api"; s.dataset.yt = "1";
      document.head.appendChild(s);
    }
  });
}

