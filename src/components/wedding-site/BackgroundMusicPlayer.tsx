import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { Music, Pause, Play, ChevronDown, Volume2, VolumeX } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { PALETTES, useSettings } from '@/lib/settings';

export type ParsedMusicSource =
  | { kind: 'youtube'; videoId?: string; playlistId?: string; embedUrl: string }
  | { kind: 'spotify'; embedType: string; id: string; embedUrl: string }
  | { kind: 'audio'; url: string };

export function parseMusicSource(rawUrl?: string, autoPlay = true): ParsedMusicSource | null {
  const url = (rawUrl || '').trim();
  if (!url) return null;

  // 1. Spotify links (https://open.spotify.com/track/..., playlist, album, episode, show or spotify:track:...)
  const spotifyWebMatch = url.match(
    /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist|episode|show)\/([a-zA-Z0-9]+)/i
  );
  if (spotifyWebMatch) {
    const embedType = spotifyWebMatch[1].toLowerCase();
    const id = spotifyWebMatch[2];
    return {
      kind: 'spotify',
      embedType,
      id,
      embedUrl: `https://open.spotify.com/embed/${embedType}/${id}?utm_source=generator&theme=0`,
    };
  }

  const spotifyUriMatch = url.match(/^spotify:(track|album|playlist|episode|show):([a-zA-Z0-9]+)$/i);
  if (spotifyUriMatch) {
    const embedType = spotifyUriMatch[1].toLowerCase();
    const id = spotifyUriMatch[2];
    return {
      kind: 'spotify',
      embedType,
      id,
      embedUrl: `https://open.spotify.com/embed/${embedType}/${id}?utm_source=generator&theme=0`,
    };
  }

  // 2. YouTube links (watch?v=, youtu.be/, shorts/, embed/, live/, music.youtube.com, playlist?list=)
  try {
    const normalizedUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    const parsed = new URL(normalizedUrl);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const videoId = parsed.pathname.split('/').filter(Boolean)[0];
      if (videoId) {
        const params = new URLSearchParams({
          enablejsapi: '1',
          autoplay: autoPlay ? '1' : '0',
          loop: '1',
          playlist: videoId,
          controls: '0',
          playsinline: '1',
          rel: '0',
          origin: typeof window !== 'undefined' ? window.location.origin : '',
        });
        return {
          kind: 'youtube',
          videoId,
          embedUrl: `https://www.youtube.com/embed/${videoId}?${params.toString()}`,
        };
      }
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      let videoId = parsed.searchParams.get('v') || '';
      const playlistId = parsed.searchParams.get('list') || '';

      if (!videoId) {
        const segments = parsed.pathname.split('/').filter(Boolean);
        if (segments[0] && ['shorts', 'embed', 'live', 'v'].includes(segments[0]) && segments[1]) {
          videoId = segments[1];
        }
      }

      if (videoId) {
        const params = new URLSearchParams({
          enablejsapi: '1',
          autoplay: autoPlay ? '1' : '0',
          loop: '1',
          playlist: playlistId || videoId,
          controls: '0',
          playsinline: '1',
          rel: '0',
          origin: typeof window !== 'undefined' ? window.location.origin : '',
        });
        return {
          kind: 'youtube',
          videoId,
          playlistId: playlistId || undefined,
          embedUrl: `https://www.youtube.com/embed/${videoId}?${params.toString()}`,
        };
      }

      if (playlistId) {
        const params = new URLSearchParams({
          enablejsapi: '1',
          listType: 'playlist',
          list: playlistId,
          autoplay: autoPlay ? '1' : '0',
          loop: '1',
          controls: '0',
          playsinline: '1',
          rel: '0',
          origin: typeof window !== 'undefined' ? window.location.origin : '',
        });
        return {
          kind: 'youtube',
          playlistId,
          embedUrl: `https://www.youtube.com/embed/videoseries?${params.toString()}`,
        };
      }
    }
  } catch {
    // Fall through to direct audio check
  }

  // 3. Direct audio URL fallback (.mp3, .wav, .ogg, .m4a, etc.)
  if (/^https?:\/\//i.test(url)) {
    return {
      kind: 'audio',
      url,
    };
  }

  return null;
}

export function BackgroundMusicPlayer() {
  const { weddingId } = useParams();
  const { settings, loading } = useSettings(weddingId);
  const location = useLocation();

  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const userPausedRef = useRef(false);

  const autoPlay = settings?.backgroundMusicAutoPlay !== false;
  const volume = typeof settings?.backgroundMusicVolume === 'number' ? settings.backgroundMusicVolume : 50;
  const trackTitle = (settings?.backgroundMusicTitle || '').trim() || 'Background Music';

  const source = useMemo(
    () => parseMusicSource(settings?.backgroundMusicUrl, autoPlay),
    [settings?.backgroundMusicUrl, autoPlay]
  );

  const [isPlaying, setIsPlaying] = useState(autoPlay);
  const [isMuted, setIsMuted] = useState(false);
  const [spotifyExpanded, setSpotifyExpanded] = useState(true);

  const pages = settings?.customPages || [];
  const homeSlug = useMemo(() => {
    const hp =
      pages.find((p: any) => p.isHome && p.enabled !== false) ??
      pages.find((p: any) => p.enabled !== false);
    return hp?.slug ?? null;
  }, [pages]);

  const isHomePage = useMemo(() => {
    const pathParts = location.pathname.split('/').filter(Boolean);
    const lastPart = pathParts[pathParts.length - 1] || '';

    if (lastPart === 'home') return true;
    if (!lastPart || lastPart === weddingId || (settings?.slug && lastPart === settings.slug)) {
      return true;
    }
    const currentPageObj = pages.find((p: any) => p.slug === lastPart && p.enabled !== false);
    if (currentPageObj?.isHome) return true;
    if (homeSlug && lastPart === homeSlug) return true;
    return false;
  }, [location.pathname, weddingId, settings?.slug, pages, homeSlug]);

  const isWeddingSite = location.pathname.includes('/site/');
  const isSpecialRoute =
    location.pathname.endsWith('/coordinator') ||
    location.pathname.endsWith('/seat-finder');

  const isActive =
    !loading &&
    isWeddingSite &&
    !isSpecialRoute &&
    (!isHomePage || Boolean(settings?.singlePageMode)) &&
    Boolean(settings?.backgroundMusicEnabled) &&
    Boolean(source);

  const sendYouTubeCommand = (func: string, args: any[] = []) => {
    const win = ytIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({
        event: 'command',
        func,
        args,
      }),
      '*'
    );
  };

  // Reset state cleanly when leaving/entering active state or changing track
  useEffect(() => {
    if (!isActive) {
      userPausedRef.current = false;
      setIsPlaying(false);
      return;
    }
    userPausedRef.current = !autoPlay;
    setIsPlaying(autoPlay);
    if (source?.kind === 'spotify') {
      setSpotifyExpanded(true);
    }
  }, [isActive, autoPlay, source?.kind, settings?.backgroundMusicUrl]);

  // Listen for YouTube player state updates
  useEffect(() => {
    if (!isActive || source?.kind !== 'youtube') return;

    const handleYtMessage = (event: MessageEvent) => {
      if (typeof event.data !== 'string') return;
      if (!event.origin.includes('youtube.com') && !event.origin.includes('youtube-nocookie.com')) return;
      try {
        const payload = JSON.parse(event.data);
        if (payload?.event === 'infoDelivery' && payload?.info) {
          if (typeof payload.info.playerState === 'number') {
            if (payload.info.playerState === 1) {
              setIsPlaying(true);
              window.dispatchEvent(new CustomEvent('wedding-media-play', { detail: { type: 'music' } }));
            } else if (payload.info.playerState === 2) {
              setIsPlaying(false);
            }
          }
        }
      } catch {
        // Ignore non-JSON postMessages
      }
    };

    window.addEventListener('message', handleYtMessage);
    return () => window.removeEventListener('message', handleYtMessage);
  }, [isActive, source?.kind]);

  // Pause background music if an embedded wedding video starts playing
  useEffect(() => {
    if (!isActive) return;

    const handleOtherMedia = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail?.type === 'video') {
        userPausedRef.current = true;
        setIsPlaying(false);
        if (source?.kind === 'youtube') {
          sendYouTubeCommand('pauseVideo');
        } else if (source?.kind === 'audio' && audioRef.current) {
          audioRef.current.pause();
        }
      }
    };

    window.addEventListener('wedding-media-play', handleOtherMedia);
    return () => window.removeEventListener('wedding-media-play', handleOtherMedia);
  }, [isActive, source?.kind]);

  // Unlock autoplay on first user gesture if browser blocked initial unmuted autoplay
  useEffect(() => {
    if (!isActive || !autoPlay || source?.kind === 'spotify') return;

    const tryResumeOnGesture = () => {
      if (userPausedRef.current) return;
      if (source?.kind === 'youtube') {
        sendYouTubeCommand('setVolume', [isMuted ? 0 : volume]);
        sendYouTubeCommand('playVideo');
        setIsPlaying(true);
        window.dispatchEvent(new CustomEvent('wedding-media-play', { detail: { type: 'music' } }));
      } else if (source?.kind === 'audio' && audioRef.current && audioRef.current.paused) {
        audioRef.current.volume = isMuted ? 0 : volume / 100;
        audioRef.current
          .play()
          .then(() => {
            setIsPlaying(true);
            window.dispatchEvent(new CustomEvent('wedding-media-play', { detail: { type: 'music' } }));
          })
          .catch(() => {});
      }
    };

    window.addEventListener('pointerdown', tryResumeOnGesture, { once: true });
    window.addEventListener('keydown', tryResumeOnGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', tryResumeOnGesture);
      window.removeEventListener('keydown', tryResumeOnGesture);
    };
  }, [isActive, autoPlay, source?.kind, volume, isMuted]);

  // Sync direct <audio> element playback & volume
  useEffect(() => {
    if (!isActive || source?.kind !== 'audio' || !audioRef.current) return;
    const el = audioRef.current;
    el.volume = isMuted ? 0 : Math.max(0, Math.min(1, volume / 100));

    if (autoPlay && !userPausedRef.current) {
      el.play()
        .then(() => {
          setIsPlaying(true);
          window.dispatchEvent(new CustomEvent('wedding-media-play', { detail: { type: 'music' } }));
        })
        .catch(() => {
          setIsPlaying(false);
        });
    }
  }, [isActive, source?.kind, autoPlay, volume, isMuted]);

  // Sync YouTube volume changes
  useEffect(() => {
    if (!isActive || source?.kind !== 'youtube') return;
    sendYouTubeCommand('setVolume', [isMuted ? 0 : volume]);
  }, [isActive, source?.kind, volume, isMuted]);

  if (!isActive || !source) return null;

  // Match wedding site palette styling cleanly (same conventions as FloatingRSVP)
  const sitePalette = settings?.siteStyles?.palette;
  const currentPalette = PALETTES.find((p) => JSON.stringify(p.colors) === JSON.stringify(sitePalette));

  const getLuminance = (hex: string) => {
    if (!hex) return 1;
    const cleanHex = hex.replace('#', '');
    const r = parseInt(cleanHex.substring(0, 2), 16) || 0;
    const g = parseInt(cleanHex.substring(2, 4), 16) || 0;
    const b = parseInt(cleanHex.substring(4, 6), 16) || 0;
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  };

  const isDarkBg = sitePalette && sitePalette[0] ? getLuminance(sitePalette[0]) < 0.5 : false;
  let bg = isDarkBg ? sitePalette?.[1] || sitePalette?.[0] || '#ffffff' : sitePalette?.[4] || '#000000';
  let text = isDarkBg ? sitePalette?.[4] || '#000000' : sitePalette?.[0] || '#ffffff';

  if (currentPalette) {
    const p = currentPalette.colors;
    switch (currentPalette.name) {
      case 'Blue Sky':
      case 'Rose Red':
      case 'Neutral Taupe':
        bg = p[3];
        text = p[0];
        break;
      case 'Golden Sun':
      case 'Olive Grove':
        bg = p[4];
        text = p[2];
        break;
      case 'Minimal Mono':
        bg = p[3];
        text = p[1];
        break;
      case 'Classic Navy':
      case 'Rustic Red':
        bg = p[2];
        text = p[0];
        break;
    }
  }

  const handleTogglePlay = () => {
    if (source.kind === 'youtube') {
      if (isPlaying) {
        userPausedRef.current = true;
        sendYouTubeCommand('pauseVideo');
        setIsPlaying(false);
      } else {
        userPausedRef.current = false;
        sendYouTubeCommand('setVolume', [isMuted ? 0 : volume]);
        sendYouTubeCommand('playVideo');
        setIsPlaying(true);
        window.dispatchEvent(new CustomEvent('wedding-media-play', { detail: { type: 'music' } }));
      }
      return;
    }

    if (source.kind === 'audio' && audioRef.current) {
      if (!audioRef.current.paused) {
        userPausedRef.current = true;
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        userPausedRef.current = false;
        audioRef.current.volume = isMuted ? 0 : Math.max(0, Math.min(1, volume / 100));
        audioRef.current
          .play()
          .then(() => {
            setIsPlaying(true);
            window.dispatchEvent(new CustomEvent('wedding-media-play', { detail: { type: 'music' } }));
          })
          .catch(() => {});
      }
    }
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (source.kind === 'youtube') {
      sendYouTubeCommand('setVolume', [nextMuted ? 0 : volume]);
    } else if (source.kind === 'audio' && audioRef.current) {
      audioRef.current.volume = nextMuted ? 0 : Math.max(0, Math.min(1, volume / 100));
    }
  };

  const handleYtLoad = () => {
    // Enable YouTube postMessage API listening & initial volume
    const win = ytIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*');
    sendYouTubeCommand('setVolume', [isMuted ? 0 : volume]);
    if (autoPlay && !userPausedRef.current) {
      sendYouTubeCommand('playVideo');
    }
  };

  return (
    <>
      {/* Persistent hidden engine for YouTube continuous playback across non-Home pages */}
      {source.kind === 'youtube' && (
        <iframe
          ref={ytIframeRef}
          src={source.embedUrl}
          title={trackTitle}
          allow="autoplay; encrypted-media"
          onLoad={handleYtLoad}
          className="fixed -left-[9999px] -top-[9999px] w-[200px] h-[200px] opacity-0 pointer-events-none"
          aria-hidden="true"
        />
      )}

      {/* Persistent audio element for direct audio links */}
      {source.kind === 'audio' && (
        <audio ref={audioRef} src={source.url} loop playsInline preload="auto" />
      )}

      {/* Spotify continuous embed: stays mounted even when minimized so music keeps playing across pages */}
      {source.kind === 'spotify' && (
        <div
          className={
            spotifyExpanded
              ? 'fixed bottom-20 right-6 md:bottom-24 md:right-8 z-[9998] w-[290px] sm:w-[320px] rounded-2xl overflow-hidden shadow-2xl border border-black/10 bg-[#121212] transition-all duration-300'
              : 'fixed -left-[9999px] -top-[9999px] w-[300px] h-[80px] opacity-0 pointer-events-none'
          }
        >
          {spotifyExpanded && (
            <div className="flex items-center justify-between px-3.5 py-2 bg-[#181818] text-white border-b border-white/10">
              <div className="flex items-center gap-2 min-w-0">
                <Music className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="text-[11px] font-semibold tracking-wide truncate">{trackTitle}</span>
              </div>
              <button
                type="button"
                onClick={() => setSpotifyExpanded(false)}
                className="p-1 text-white/70 hover:text-white transition-colors"
                title="Minimize music player"
                aria-label="Minimize music player"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          )}
          <iframe
            src={source.embedUrl}
            width="100%"
            height="152"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="eager"
            title={trackTitle}
            className="block border-0"
          />
        </div>
      )}

      {/* Floating Corner Control */}
      <AnimatePresence>
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          className="fixed bottom-6 right-6 md:bottom-8 md:right-8 z-[9998] flex items-center gap-2"
        >
          {source.kind === 'spotify' ? (
            <button
              type="button"
              onClick={() => setSpotifyExpanded((prev) => !prev)}
              style={{ backgroundColor: bg, color: text, borderColor: bg }}
              className="h-12 px-4 rounded-full border shadow-lg flex items-center gap-2.5 text-xs font-bold uppercase tracking-widest transition-transform hover:scale-105 active:scale-95"
              title={spotifyExpanded ? 'Hide Spotify Player' : `Open ${trackTitle}`}
              aria-label="Toggle Background Music Player"
            >
              <Music className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline max-w-[140px] truncate">{trackTitle}</span>
            </button>
          ) : (
            <div
              style={{ backgroundColor: bg, color: text, borderColor: bg }}
              className="h-12 rounded-full border shadow-lg flex items-center overflow-hidden"
            >
              <button
                type="button"
                onClick={handleTogglePlay}
                className="h-full pl-3.5 pr-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-widest hover:opacity-85 transition-opacity"
                title={isPlaying ? 'Pause Background Music' : 'Play Background Music'}
                aria-label={isPlaying ? 'Pause Background Music' : 'Play Background Music'}
              >
                {isPlaying ? <Pause className="w-4 h-4 shrink-0" /> : <Play className="w-4 h-4 shrink-0" />}
                <span className="hidden sm:inline max-w-[130px] truncate">{trackTitle}</span>
                {isPlaying && (
                  <span className="flex items-end gap-[2px] h-3 shrink-0" aria-hidden="true">
                    <span className="w-[2px] bg-current animate-[pulse_0.8s_ease-in-out_infinite] h-2" />
                    <span className="w-[2px] bg-current animate-[pulse_1.1s_ease-in-out_infinite] h-3" />
                    <span className="w-[2px] bg-current animate-[pulse_0.9s_ease-in-out_infinite] h-1.5" />
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                className="h-full pl-1.5 pr-3.5 flex items-center justify-center border-l border-current/20 hover:opacity-85 transition-opacity"
                title={isMuted ? 'Unmute Music' : 'Mute Music'}
                aria-label={isMuted ? 'Unmute Music' : 'Mute Music'}
              >
                {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </>
  );
}
