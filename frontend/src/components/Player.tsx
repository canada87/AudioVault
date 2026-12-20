import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import WaveSurfer from 'wavesurfer.js';
import { Pause, Play, RotateCcw, X } from 'lucide-react';
import { format } from 'date-fns';
import { getAudioUrl } from '../api/records';
import type { AudioRecord } from '../api/records';
import { formatDuration } from './DurationDisplay';
import { recordTitle } from '../lib/records';

// One app-wide player docked at the bottom: playback keeps going while you move around.

type Track = Pick<AudioRecord, 'id' | 'original_name' | 'display_name' | 'recorded_at'>;

interface PlayerState {
  track: Track | null;
  playing: boolean;
  /** Load and play `record`, or toggle play/pause if it is already loaded. */
  playRecord: (record: Track) => void;
  stop: () => void;
}

const PlayerContext = createContext<PlayerState | null>(null);

export function usePlayer(): PlayerState {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer outside PlayerProvider');
  return ctx;
}

const SPEEDS = [1, 1.25, 1.5, 2];

export function PlayerProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [track, setTrack] = useState<Track | null>(null);
  const [playing, setPlaying] = useState(false);
  const wsRef = useRef<WaveSurfer | null>(null);

  const playRecord = useCallback(
    (record: Track) => {
      if (track?.id === record.id && wsRef.current) {
        void wsRef.current.playPause();
        return;
      }
      setTrack(record);
    },
    [track?.id],
  );
  const stop = useCallback(() => setTrack(null), []);

  return (
    <PlayerContext.Provider value={{ track, playing, playRecord, stop }}>
      {children}
      {track && <Dock key={track.id} track={track} wsRef={wsRef} onPlaying={setPlaying} onClose={stop} />}
    </PlayerContext.Provider>
  );
}

function Dock({
  track,
  wsRef,
  onPlaying,
  onClose,
}: {
  track: Track;
  wsRef: React.MutableRefObject<WaveSurfer | null>;
  onPlaying: (p: boolean) => void;
  onClose: () => void;
}): React.ReactElement {
  const waveRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!waveRef.current) return undefined;
    const ws = WaveSurfer.create({
      container: waveRef.current,
      waveColor: '#57534e',
      progressColor: '#fdba74',
      cursorColor: '#fafaf9',
      barWidth: 2,
      barGap: 2,
      barRadius: 2,
      height: 32,
      normalize: true,
    });
    // destroy() aborts a pending load; real load errors also arrive through the 'error' event below
    ws.load(getAudioUrl(track.id)).catch(() => undefined);
    ws.on('ready', (d) => {
      setDuration(d);
      void ws.play();
    });
    ws.on('timeupdate', (t) => setTime(t));
    ws.on('play', () => {
      setPlaying(true);
      onPlaying(true);
    });
    ws.on('pause', () => {
      setPlaying(false);
      onPlaying(false);
    });
    ws.on('finish', () => {
      setPlaying(false);
      onPlaying(false);
    });
    ws.on('error', (e) => setError(String(e)));
    wsRef.current = ws;
    return () => {
      ws.destroy();
      wsRef.current = null;
      onPlaying(false);
    };
  }, [track.id, wsRef, onPlaying]);

  const { base, title } = recordTitle(track);
  const cycleSpeed = (): void => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    wsRef.current?.setPlaybackRate(next);
  };

  return (
    <div className="h-16 shrink-0 bg-foreground text-background flex items-center gap-3.5 px-5" role="region" aria-label="Audio player">
      <button
        type="button"
        onClick={() => wsRef.current?.skip(-15)}
        className="flex flex-col items-center text-[10px] text-stone-400 hover:text-white cursor-pointer"
        aria-label="Back 15 seconds"
      >
        <RotateCcw className="w-3.5 h-3.5" aria-hidden />
        15
      </button>
      <button
        type="button"
        onClick={() => void wsRef.current?.playPause()}
        className="grid place-items-center w-[38px] h-[38px] rounded-full bg-background text-foreground hover:bg-white cursor-pointer"
        aria-label={playing ? 'Pause' : 'Play'}
      >
        {playing ? <Pause className="w-4 h-4" fill="currentColor" /> : <Play className="w-4 h-4 ml-0.5" fill="currentColor" />}
      </button>
      <Link to={`/recordings/${track.id}`} className="w-56 min-w-0 text-[13px] hover:underline">
        <span className={`block truncate ${title ? '' : 'font-mono text-xs'}`}>{title ?? base}</span>
        <span className="block text-xs text-stone-400">{format(new Date(track.recorded_at * 1000), 'EEE d MMM · HH:mm')}</span>
      </Link>
      <span className="text-xs text-stone-300 tabular-nums">{formatDuration(time)}</span>
      <div ref={waveRef} className="flex-1 min-w-0 cursor-pointer" aria-label="Seek" />
      {error && <span className="text-xs text-red-300">Can’t play this file</span>}
      <span className="text-xs text-stone-300 tabular-nums">{formatDuration(duration || null)}</span>
      <button
        type="button"
        onClick={cycleSpeed}
        className="text-xs tabular-nums border border-stone-600 rounded-md px-2 py-0.5 text-stone-200 hover:border-stone-400 cursor-pointer"
        aria-label={`Playback speed ${speed}×, click to change`}
      >
        {speed}×
      </button>
      <button type="button" onClick={onClose} className="text-stone-400 hover:text-white cursor-pointer" aria-label="Close player">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
