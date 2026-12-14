import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCheck,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Film,
  FolderOpen,
  Pause,
  Play,
  X,
} from 'lucide-react';
import type { AttachmentData, ChatMessage } from '../types/shush';
import { formatBytes, formatDuration } from '../storage/mediaStore';
import { captureVideoThumbnail } from '../utils/videoThumbnail';

function formatTransferSpeed(bps?: number): string {
  if (!bps || !Number.isFinite(bps) || bps < 1024) return '';
  if (bps < 1024 * 1024) return `${(bps / 1024).toFixed(0)} KB/s`;
  return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`;
}

function formatTransferEta(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '';
  if (sec < 60) return `${Math.ceil(sec)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.ceil(sec % 60);
  return `${m}m ${s}s`;
}

function getCleanTransferLabel(
  att: AttachmentData,
  isMe: boolean,
  peerName: string,
  isDownloading: boolean,
  hdProg?: number
): string {
  const isP2P = att.transferMode === 'p2p' || att.transferMode === 'hybrid';
  const isFolder =
    att.mimeType === 'application/x-shush-vfs' || Boolean(att.vfsEntries && att.vfsEntries.length > 1);
  const tState = att.transferState;
  const tPct = Math.round((att.transferProgress || 0) * 100);
  const speedText = formatTransferSpeed(att.transferSpeedBps);
  const etaText = formatTransferEta(att.transferEtaSec);
  const hasLocal = Boolean(att.localMediaId);

  if (isP2P && tState && tState !== 'completed') {
    if (tState === 'transferring') {
      return [
        formatBytes(att.fileSizeBytes),
        `${isMe ? 'Sending' : 'Receiving'} ${tPct}%`,
        speedText,
        etaText,
      ]
        .filter(Boolean)
        .join(' · ');
    }
    if (tState === 'connecting') {
      return `${formatBytes(att.fileSizeBytes)} · ${isMe ? 'Sending…' : 'Preparing…'}`;
    }
    if (tState === 'waiting-peer') {
      return `${formatBytes(att.fileSizeBytes)} · ${
        isMe ? `Queued for ${peerName}` : 'Tap to download'
      }`;
    }
    if (tState === 'paused') {
      return `${formatBytes(att.fileSizeBytes)} · Paused (${tPct}%)`;
    }
    if (tState === 'failed') {
      return `${formatBytes(att.fileSizeBytes)} · Tap to retry`;
    }
    if (tState === 'canceled') {
      return `${formatBytes(att.fileSizeBytes)} · Canceled`;
    }
  }

  if (isDownloading) {
    return typeof hdProg === 'number' && hdProg > 0
      ? `Downloading ${Math.round(hdProg * 100)}%`
      : 'Downloading…';
  }

  if (hasLocal) {
    const parts = [formatBytes(att.fileSizeBytes)];
    if (isFolder && att.vfsEntries) parts.push(`${att.vfsEntries.length} files`);
    if (att.savedToDevice) parts.push('Saved');
    return parts.join(' · ');
  }

  return `${formatBytes(att.fileSizeBytes)} · Tap to download`;
}

interface ChatVideoCardProps {
  msg: ChatMessage;
  att: AttachmentData;
  videoSrc?: string;
  isMe: boolean;
  peerName: string;
  sameNext: boolean;
  isFramelessMedia: boolean;
  formattedTime: string;
  onOpenPreview: () => void;
  onDownloadOrResume: () => void;
  onPause: (transferId: string) => void;
  onResume: (transferId: string) => void;
  onCancel: (transferId: string) => void;
}

export const ChatVideoCard: React.FC<ChatVideoCardProps> = ({
  msg,
  att,
  videoSrc,
  isMe,
  peerName,
  sameNext,
  isFramelessMedia,
  formattedTime,
  onOpenPreview,
  onDownloadOrResume,
  onPause,
  onResume,
  onCancel,
}) => {
  const [posterUrl, setPosterUrl] = useState<string | undefined>(
    att.lightDataUrl || att.microPreviewDataUrl
  );
  const [durationSec, setDurationSec] = useState<number | undefined>(undefined);

  useEffect(() => {
    if (att.lightDataUrl || att.microPreviewDataUrl) {
      setPosterUrl(att.lightDataUrl || att.microPreviewDataUrl);
    }
  }, [att.lightDataUrl, att.microPreviewDataUrl]);

  useEffect(() => {
    if (!videoSrc || posterUrl) return;
    let cancelled = false;
    void captureVideoThumbnail(videoSrc).then((res) => {
      if (!cancelled && res) {
        setPosterUrl(res.posterDataUrl);
        if (res.durationSec) setDurationSec(res.durationSec);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [videoSrc, posterUrl]);

  const isP2P = att.transferMode === 'p2p' || att.transferMode === 'hybrid';
  const tState = att.transferState;
  const isTransferring =
    isP2P &&
    tState &&
    tState !== 'completed' &&
    tState !== 'canceled' &&
    !(isMe && tState === 'waiting-peer' && att.localMediaId && att.activeTierLabel === 'Mesh Ready');
  const tPct = Math.round((att.transferProgress || 0) * 100);
  const hasLocal = Boolean(att.localMediaId);
  const canPause =
    isTransferring &&
    Boolean(att.transferId) &&
    (tState === 'transferring' || tState === 'connecting');
  const canResume =
    isTransferring &&
    Boolean(att.transferId) &&
    (tState === 'paused' || tState === 'failed' || (!isMe && tState === 'waiting-peer'));

  const handleCardTap = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (hasLocal) {
      onOpenPreview();
    } else if (canResume && att.transferId) {
      onResume(att.transferId);
    } else {
      onDownloadOrResume();
    }
  };

  return (
    <div
      onClick={handleCardTap}
      className="relative overflow-hidden rounded-[20px] w-[248px] sm:w-[268px] aspect-[4/3] bg-[#0B1420] cursor-pointer group select-none"
    >
      {posterUrl ? (
        <img
          src={posterUrl}
          alt={att.fileName}
          className="w-full h-full object-cover block"
        />
      ) : (
        <div className="w-full h-full bg-gradient-to-br from-[#102033] via-[#0B1624] to-[#070E18] flex flex-col items-center justify-center gap-1.5 text-white/60">
          <Film className="w-7 h-7" />
          <span className="text-[11px] font-medium px-4 truncate max-w-full">{att.fileName}</span>
        </div>
      )}

      {/* Subtle gradient scrim for legibility */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/35 pointer-events-none" />

      {/* Top-left size/duration pill */}
      <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-md text-white text-[10.5px] font-mono tabular-nums inline-flex items-center gap-1 pointer-events-none">
        <Film className="w-3 h-3 text-[var(--shush-accent)]" />
        <span>
          {durationSec ? `${formatDuration(durationSec)} · ` : ''}
          {formatBytes(att.fileSizeBytes)}
        </span>
      </div>

      {/* Top-right timestamp + receipt */}
      {isFramelessMedia && !sameNext && (
        <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-md text-white text-[10px] font-mono tabular-nums inline-flex items-center gap-1 pointer-events-none">
          <span>{formattedTime}</span>
          {isMe && (
            <span className="inline-flex items-center">
              {msg.status === 'queued' && <Clock className="w-3 h-3 text-amber-200" />}
              {msg.status === 'sent' && <Check className="w-3 h-3" />}
              {msg.status === 'delivered' && <CheckCheck className="w-3 h-3" />}
              {msg.status === 'read' && <CheckCheck className="w-3 h-3 text-[#7BF7E8]" />}
            </span>
          )}
        </div>
      )}

      {/* Center sleek glass action button (Play if ready, Download/Progress if fetching) */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        {hasLocal ? (
          <div className="w-12 h-12 rounded-full bg-black/50 backdrop-blur-md border border-white/25 text-white flex items-center justify-center shadow-lg group-active:scale-90 transition-transform">
            <Play className="w-5 h-5 fill-current ml-0.5" />
          </div>
        ) : (
          <div className="w-12 h-12 rounded-full bg-black/60 backdrop-blur-md border border-white/25 text-white flex items-center justify-center shadow-lg">
            {tState === 'transferring' || tState === 'connecting' ? (
              <span className="text-[11px] font-mono font-bold tabular-nums">
                {tPct > 0 ? `${tPct}%` : '…'}
              </span>
            ) : (
              <Download className="w-5 h-5 text-[var(--shush-accent-bright)]" />
            )}
          </div>
        )}
      </div>

      {/* Sleek bottom transfer progress pill — only shown while actively transferring */}
      {isTransferring && att.transferId && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-2 inset-x-2 px-2.5 py-1.5 rounded-xl bg-black/65 backdrop-blur-md text-white space-y-1"
        >
          <div className="flex items-center justify-between gap-2 text-[10.5px] font-medium tabular-nums">
            <span className="truncate">
              {tState === 'transferring'
                ? `${isMe ? 'Sending' : 'Receiving'} ${tPct}%`
                : tState === 'connecting'
                  ? isMe
                    ? 'Sending…'
                    : 'Fetching…'
                  : tState === 'paused'
                    ? `Paused · ${tPct}%`
                    : tState === 'failed'
                      ? 'Tap to retry'
                      : isMe
                        ? `Queued for ${peerName}`
                        : 'Tap to download'}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {canPause && (
                <button
                  type="button"
                  onClick={() => onPause(att.transferId!)}
                  aria-label="Pause"
                  className="w-6 h-6 rounded-full bg-white/15 flex items-center justify-center"
                >
                  <Pause className="w-3 h-3" />
                </button>
              )}
              {canResume && (
                <button
                  type="button"
                  onClick={() => onResume(att.transferId!)}
                  aria-label="Resume"
                  className="w-6 h-6 rounded-full bg-[var(--shush-accent)] text-[var(--shush-accent-fg)] flex items-center justify-center"
                >
                  <Play className="w-3 h-3 fill-current" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onCancel(att.transferId!)}
                aria-label="Cancel"
                className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-white/80"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
          <div className="w-full h-1 rounded-full bg-white/20 overflow-hidden">
            <div
              style={{ width: `${Math.max(tState === 'connecting' ? 14 : 4, tPct)}%` }}
              className="h-full rounded-full bg-[var(--shush-accent)] transition-all duration-200"
            />
          </div>
        </div>
      )}
    </div>
  );
};

interface ChatFileCardProps {
  att: AttachmentData;
  isMe: boolean;
  peerName: string;
  isDownloading: boolean;
  hdProg?: number;
  onTapCard: () => void;
  onPause: (transferId: string) => void;
  onResume: (transferId: string) => void;
  onCancel: (transferId: string) => void;
}

export const ChatFileCard: React.FC<ChatFileCardProps> = ({
  att,
  isMe,
  peerName,
  isDownloading,
  hdProg,
  onTapCard,
  onPause,
  onResume,
  onCancel,
}) => {
  const isP2P = att.transferMode === 'p2p' || att.transferMode === 'hybrid';
  const isFolder =
    att.mimeType === 'application/x-shush-vfs' || Boolean(att.vfsEntries && att.vfsEntries.length > 1);
  const tState = att.transferState;
  const tPct = Math.round((att.transferProgress || 0) * 100);
  const hasLocal = Boolean(att.localMediaId);

  const showProgressBar =
    isP2P &&
    (tState === 'transferring' || tState === 'connecting' || tState === 'paused');
  const canPause =
    isP2P &&
    Boolean(att.transferId) &&
    (tState === 'transferring' || tState === 'connecting');
  const canResume =
    isP2P &&
    Boolean(att.transferId) &&
    (tState === 'paused' || tState === 'failed' || (!isMe && tState === 'waiting-peer' && !hasLocal));
  const canCancel =
    isP2P &&
    Boolean(att.transferId) &&
    tState !== 'completed' &&
    tState !== 'canceled' &&
    !hasLocal;

  const subtitle = getCleanTransferLabel(att, isMe, peerName, isDownloading, hdProg);

  return (
    <div
      className={`w-full mb-1.5 rounded-xl overflow-hidden ${
        isMe ? 'bg-black/15' : 'bg-[var(--shush-surface)]'
      }`}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onTapCard();
        }}
        className="w-full p-2.5 flex items-center gap-3 text-left active:opacity-85 transition-opacity"
      >
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
            isMe
              ? 'bg-current/15 text-[var(--shush-bubble-out-fg)]'
              : 'bg-[var(--shush-accent-soft)] text-[var(--shush-accent)]'
          }`}
        >
          {isFolder ? (
            <FolderOpen className="w-5 h-5" />
          ) : (
            <FileText className="w-5 h-5" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold truncate">{att.fileName}</div>
          <div className="text-[11px] opacity-80 font-mono tabular-nums truncate mt-0.5">
            {subtitle}
          </div>
        </div>
        {hasLocal ? (
          <ExternalLink className="w-4 h-4 opacity-85 shrink-0" />
        ) : (
          <Download className="w-4 h-4 opacity-85 shrink-0" />
        )}
      </button>

      {showProgressBar && (
        <div className="px-2.5 pb-2">
          <div className="w-full h-1 rounded-full bg-black/20 overflow-hidden">
            <div
              style={{ width: `${Math.max(tState === 'connecting' ? 12 : 3, tPct)}%` }}
              className={`h-full rounded-full transition-all duration-200 ${
                tState === 'paused'
                  ? 'bg-amber-400'
                  : isMe
                    ? 'bg-current'
                    : 'bg-[var(--shush-accent)]'
              }`}
            />
          </div>
        </div>
      )}

      {(canPause || canResume || canCancel) && att.transferId && (
        <div className="px-2.5 pb-2 flex items-center gap-2">
          {canPause && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPause(att.transferId!);
              }}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 active:scale-95 transition-transform ${
                isMe
                  ? 'bg-black/20 text-[var(--shush-bubble-out-fg)]'
                  : 'bg-[var(--shush-elevated)] text-[var(--shush-fg)]'
              }`}
            >
              <Pause className="w-3 h-3" />
              <span>Pause</span>
            </button>
          )}
          {canResume && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onResume(att.transferId!);
              }}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 active:scale-95 transition-transform ${
                isMe
                  ? 'bg-black/25 text-[var(--shush-bubble-out-fg)]'
                  : 'bg-[var(--shush-accent-soft)] text-[var(--shush-accent)]'
              }`}
            >
              <Download className="w-3 h-3" />
              <span>{tState === 'failed' ? 'Retry' : isMe ? 'Resume' : 'Download'}</span>
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCancel(att.transferId!);
              }}
              className="h-7 px-2 rounded-lg text-[11px] font-medium opacity-75 hover:opacity-100 inline-flex items-center gap-1 active:scale-95 transition-transform"
            >
              <X className="w-3 h-3" />
              <span>Cancel</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
