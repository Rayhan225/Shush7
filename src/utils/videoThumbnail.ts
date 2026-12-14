export interface VideoThumbnailResult {
  posterDataUrl: string;
  durationSec?: number;
}

/**
 * Extracts a crisp JPEG poster frame and duration from a video Blob or URL
 * without leaving any visible video controls or DOM artifacts.
 */
export function captureVideoThumbnail(source: Blob | string): Promise<VideoThumbnailResult | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const isBlob = typeof source !== 'string';
    const srcUrl = isBlob ? URL.createObjectURL(source) : source;
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';

    let settled = false;
    const cleanup = (res: VideoThumbnailResult | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onseeked = null;
      video.onerror = null;
      video.onloadeddata = null;
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignore cleanup errors
      }
      if (isBlob) {
        try {
          URL.revokeObjectURL(srcUrl);
        } catch {
          // Ignore
        }
      }
      resolve(res);
    };

    const drawFrame = () => {
      if (settled || !video.videoWidth || !video.videoHeight) return false;
      try {
        const maxSide = 420;
        const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
        const w = Math.max(2, Math.round(video.videoWidth * scale));
        const h = Math.max(2, Math.round(video.videoHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return false;
        ctx.drawImage(video, 0, 0, w, h);
        const posterDataUrl = canvas.toDataURL('image/jpeg', 0.78);
        const durationSec =
          Number.isFinite(video.duration) && video.duration > 0
            ? Math.round(video.duration)
            : undefined;
        cleanup({ posterDataUrl, durationSec });
        return true;
      } catch {
        return false;
      }
    };

    const timer = setTimeout(() => {
      if (!drawFrame()) cleanup(null);
    }, 3000);

    video.onloadedmetadata = () => {
      const targetTime =
        Number.isFinite(video.duration) && video.duration > 0.3
          ? Math.min(0.6, video.duration * 0.2)
          : 0.05;
      try {
        video.currentTime = targetTime;
      } catch {
        drawFrame();
      }
    };

    video.onseeked = () => {
      if (!drawFrame()) cleanup(null);
    };

    video.onloadeddata = () => {
      if (video.currentTime === 0) {
        // Fallback if seek doesn't fire on certain streams
        setTimeout(() => {
          if (!settled) drawFrame();
        }, 120);
      }
    };

    video.onerror = () => cleanup(null);
    video.src = srcUrl;
  });
}
