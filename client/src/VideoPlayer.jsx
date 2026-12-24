import { useEffect, useRef, useState } from 'react';
import { drawScene, outcomeOf, DURATION, W, H } from './pitch.js';

const streamUrl = import.meta.env.VITE_VIDEO_STREAM_URL?.trim();
const youtubeId = import.meta.env.VITE_YOUTUBE_VIDEO_ID?.trim();

function DemoScene({ ball }) {
  const canvas = useRef(null);
  const latest = useRef(ball);
  latest.current = ball; // commentary can arrive mid-animation; redraw data without restarting

  useEffect(() => {
    const el = canvas.current;
    const c = el?.getContext('2d');
    if (!c) return undefined;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = W * dpr; el.height = H * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    let frame;
    const draw = (now) => {
      const t = still ? DURATION : Math.max(0, (now - start) / 1000);
      drawScene(c, latest.current, t);
      if (t < DURATION) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [ball?.seq]);

  const o = outcomeOf(ball);
  return (
    <canvas ref={canvas} className="video pitch" role="img"
      aria-label={`Animated cricket demo, not live match footage.${ball ? ` ${o.small} on ball ${ball.overLabel}.` : ''}`} />
  );
}

export default function VideoPlayer({ ball }) {
  const videoRef = useRef(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const video = videoRef.current;
    if (!streamUrl || !video) return undefined;

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = streamUrl;
      return () => {
        video.removeAttribute('src');
        video.load();
      };
    }

    let hls;
    let cancelled = false;

    import('hls.js').then(({ default: Hls }) => {
      if (cancelled) return;
      if (!Hls.isSupported()) {
        setError('This browser does not support HLS playback.');
        return;
      }

      hls = new Hls();
      hls.loadSource(streamUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) setError('Could not play this stream. Check the URL and stream CORS settings.');
      });
    }).catch(() => {
      if (!cancelled) setError('Could not initialize HLS playback.');
    });

    return () => {
      cancelled = true;
      hls?.destroy();
    };
  }, []);

  return (
    <section className="card video-card" aria-labelledby="video-title">
      <h2 id="video-title">{streamUrl || youtubeId ? 'Live video' : 'Match view'}</h2>
      {streamUrl ? (
        <>
          <video
            ref={videoRef}
            className="video"
            controls
            playsInline
            preload="none"
            onError={() => setError('Could not load this stream. Check the URL and stream CORS settings.')}
          />
          {error && <p className="video-error" role="status">{error}</p>}
        </>
      ) : youtubeId ? (
        <>
          <iframe
            className="video"
            src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtubeId)}?playsinline=1`}
            title="User-configured YouTube cricket video"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
          <p className="muted small">YouTube playback is not synchronized with the simulated score. The ball-synced demo is shown when no video is configured.</p>
        </>
      ) : (
        <DemoScene ball={ball} />
      )}
    </section>
  );
}
