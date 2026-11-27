import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Download,
  ExternalLink,
  Mic,
  Monitor,
  Pause,
  Play,
  Square,
  Upload,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import {
  apiFetch,
  detectPlatformFromUrl,
  formatDuration,
  formatPlatformName,
  getMeetingLaunchUrls,
} from '../lib/api.ts';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { ActionItem, MeetingDetail, PlatformType, TranscriptSegment } from '../types/prime.ts';

interface TranscribeResponse {
  noSpeechDetected: boolean;
  transcriptText: string;
  structured: {
    summary: string;
    participants: string[];
    keyDecisions: string[];
    topics: string[];
    actionItems: Array<{
      title: string;
      assignee: string;
      dueDate: string | null;
      priority: 'low' | 'medium' | 'high';
    }>;
    segments: Array<{
      speaker: string;
      text: string;
      timestampSeconds: number;
    }>;
  };
}

function generateMeetingDocId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `mtg_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `mtg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

interface CaptureStudioViewProps {
  defaultPlatform: PlatformType;
  initialMeeting?: {
    title?: string;
    platform?: PlatformType;
    meetingUrl?: string;
  } | null;
  onMeetingCreated: (meeting: MeetingDetail, localMediaUrl?: string) => void;
}

type CaptureMode = 'screen_audio' | 'mic_only' | 'bot' | 'upload';
type RecordingState = 'idle' | 'recording' | 'paused' | 'recorded' | 'saving';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded media.'));
    reader.readAsDataURL(blob);
  });
}

export function CaptureStudioView({
  defaultPlatform,
  initialMeeting,
  onMeetingCreated,
}: CaptureStudioViewProps) {
  const [meetingUrl, setMeetingUrl] = useState(
    initialMeeting?.meetingUrl || ''
  );
  const [platform, setPlatform] = useState<PlatformType>(
    initialMeeting?.platform || defaultPlatform
  );
  const [title, setTitle] = useState(initialMeeting?.title || '');
  const [captureMode, setCaptureMode] = useState<CaptureMode>('screen_audio');
  const [includeMic, setIncludeMic] = useState(true);

  const [recState, setRecState] = useState<RecordingState>('idle');
  const [isStarting, setIsStarting] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [liveCaptions, setLiveCaptions] = useState<string[]>([]);
  const [manualNotes, setManualNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [iframeDisplayBlocked, setIframeDisplayBlocked] = useState(false);

  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedMimeType, setRecordedMimeType] = useState<string>('audio/webm');
  const [hasScreenTrack, setHasScreenTrack] = useState(false);

  const [botJoinEnabled, setBotJoinEnabled] = useState<boolean | null>(null);
  const [dbConfigured, setDbConfigured] = useState<boolean>(false);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [botName, setBotName] = useState('Prime Notetaker');
  const [botDispatching, setBotDispatching] = useState(false);
  const [botImporting, setBotImporting] = useState(false);
  const [activeBot, setActiveBot] = useState<{
    botId: string;
    meetingId: number;
    status: string;
    subCode?: string | null;
    isTerminal: boolean;
  } | null>(null);

  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioRecorderRef = useRef<MediaRecorder | null>(null);
  const mainStopPromiseRef = useRef<Promise<Blob> | null>(null);
  const audioStopPromiseRef = useRef<Promise<Blob | null> | null>(null);
  const streamsRef = useRef<MediaStream[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const speechRef = useRef<any>(null);
  const speechShouldRunRef = useRef<boolean>(false);
  const speechRestartTimerRef = useRef<number | null>(null);
  const videoChunksRef = useRef<Blob[]>([]);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordedAudioBlobRef = useRef<Blob | null>(null);
  const liveFirestoreDocIdsRef = useRef<Set<string>>(new Set());

  const launchUrls = getMeetingLaunchUrls(meetingUrl, platform);
  const validMeetingUrl = launchUrls?.directUrl || null;

  useEffect(() => {
    const detected = detectPlatformFromUrl(meetingUrl);
    if (detected) {
      setPlatform(detected);
    }
  }, [meetingUrl]);

  useEffect(() => {
    if (initialMeeting) {
      if (initialMeeting.title !== undefined) setTitle(initialMeeting.title);
      if (initialMeeting.platform) setPlatform(initialMeeting.platform);
      if (initialMeeting.meetingUrl !== undefined) {
        setMeetingUrl(initialMeeting.meetingUrl);
      }
    }
  }, [initialMeeting]);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((health) => {
        if (!active || !health) return;
        setDbConfigured(Boolean(health.dbConfigured));
        setGeminiConfigured(
          typeof health.geminiConfigured === 'boolean'
            ? health.geminiConfigured
            : null
        );
      })
      .catch(() => {});

    apiFetch<{ botJoinEnabled: boolean }>('/api/bot/capabilities')
      .then((res) => {
        if (active) setBotJoinEnabled(Boolean(res.botJoinEnabled));
      })
      .catch(() => {
        if (active) setBotJoinEnabled(false);
      });
    return () => {
      active = false;
      speechShouldRunRef.current = false;
      cleanupMediaResources();
    };
  }, []);

  useEffect(() => {
    if (!activeBot || activeBot.isTerminal) return;
    const pollId = window.setInterval(async () => {
      try {
        const res = await apiFetch<{
          status: string;
          subCode?: string | null;
          isTerminal: boolean;
        }>(
          `/api/meetings/${activeBot.meetingId}/bot-status?botId=${encodeURIComponent(activeBot.botId)}`
        );
        setActiveBot((prev) =>
          prev
            ? {
                ...prev,
                status: res.status,
                subCode: res.subCode,
                isTerminal: res.isTerminal,
              }
            : null
        );
      } catch {
        // Retry on next interval
      }
    }, 5000);
    return () => window.clearInterval(pollId);
  }, [activeBot]);

  const stopSpeechRecognition = () => {
    speechShouldRunRef.current = false;
    if (speechRestartTimerRef.current) {
      window.clearTimeout(speechRestartTimerRef.current);
      speechRestartTimerRef.current = null;
    }
    if (speechRef.current) {
      try {
        speechRef.current.onend = null;
        speechRef.current.stop();
      } catch {
        // ignore stop errors
      }
      speechRef.current = null;
    }
  };

  const cleanupMediaResources = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    stopSpeechRecognition();
    streamsRef.current.forEach((stream) => {
      stream.getTracks().forEach((track) => track.stop());
    });
    streamsRef.current = [];
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  const drawWaveform = (analyser: AnalyserNode) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const renderFrame = () => {
      rafRef.current = window.requestAnimationFrame(renderFrame);
      analyser.getByteTimeDomainData(dataArray);

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.04)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.lineWidth = 2;
      ctx.strokeStyle = '#2563EB';
      ctx.beginPath();

      const sliceWidth = canvas.width / bufferLength;
      let x = 0;
      for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 128.0;
        const y = (v * canvas.height) / 2;
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
        x += sliceWidth;
      }
      ctx.lineTo(canvas.width, canvas.height / 2);
      ctx.stroke();
    };

    renderFrame();
  };

  const startLiveSpeechRecognition = () => {
    const SpeechRec =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;

    speechShouldRunRef.current = true;
    try {
      const recognition = new SpeechRec();
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.lang = 'en-US';
      recognition.onresult = (event: any) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (event.results[i].isFinal) {
            const text = event.results[i][0]?.transcript?.trim();
            if (text) {
              setLiveCaptions((prev) => [...prev, text]);
            }
          }
        }
      };
      recognition.onerror = (event: any) => {
        if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed') {
          speechShouldRunRef.current = false;
        }
      };
      recognition.onend = () => {
        if (speechShouldRunRef.current) {
          speechRestartTimerRef.current = window.setTimeout(() => {
            if (speechShouldRunRef.current) {
              startLiveSpeechRecognition();
            }
          }, 250);
        }
      };
      recognition.start();
      speechRef.current = recognition;
    } catch {
      // ignore if unsupported in browser
    }
  };

  const createSafeRecorder = (
    stream: MediaStream,
    preferredMimes: string[],
    extraOptions?: MediaRecorderOptions
  ): MediaRecorder => {
    const supportedMime =
      typeof MediaRecorder !== 'undefined' &&
      typeof MediaRecorder.isTypeSupported === 'function'
        ? preferredMimes.find((m) => MediaRecorder.isTypeSupported(m))
        : undefined;

    if (supportedMime) {
      try {
        return new MediaRecorder(stream, {
          ...extraOptions,
          mimeType: supportedMime,
        });
      } catch {
        // Fall through to default MediaRecorder constructor
      }
    }
    return extraOptions
      ? new MediaRecorder(stream, extraOptions)
      : new MediaRecorder(stream);
  };

  const startRecording = async (overrideMode?: CaptureMode) => {
    if (isStarting) return;
    const activeMode = overrideMode ?? captureMode;
    if (overrideMode && overrideMode !== captureMode) {
      setCaptureMode(overrideMode);
    }

    setError(null);
    setStatusMessage(null);
    setIframeDisplayBlocked(false);
    setRecordedBlob(null);
    recordedAudioBlobRef.current = null;
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }
    setLiveCaptions([]);
    setElapsedSeconds(0);
    videoChunksRef.current = [];
    audioChunksRef.current = [];

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError(
        'Media capture requires a modern browser running over HTTPS or localhost.'
      );
      return;
    }

    setIsStarting(true);

    try {
      const streamsToTrack: MediaStream[] = [];
      let displayStream: MediaStream | null = null;
      let micStream: MediaStream | null = null;
      let fellBackToMic = false;

      if (activeMode === 'screen_audio') {
        if (typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
          if (includeMic && typeof navigator.mediaDevices.getUserMedia === 'function') {
            fellBackToMic = true;
            setIframeDisplayBlocked(true);
            setHasScreenTrack(false);
          } else {
            throw new Error(
              'Screen sharing is unavailable in this browser context. Switch to Mic Only or open Prime in a new tab.'
            );
          }
        } else {
          try {
            displayStream = await navigator.mediaDevices.getDisplayMedia({
              video: { frameRate: 24 },
              audio: true,
            });
            streamsToTrack.push(displayStream);
            setHasScreenTrack(displayStream.getVideoTracks().length > 0);
          } catch (displayErr: any) {
            const msg = String(displayErr?.message || '').toLowerCase();
            const isPolicyOrUnsupported =
              displayErr?.name === 'NotSupportedError' ||
              msg.includes('permissions policy') ||
              msg.includes('disallowed') ||
              msg.includes('not allowed in this document');

            if (isPolicyOrUnsupported) {
              setIframeDisplayBlocked(true);
              if (includeMic) {
                fellBackToMic = true;
                setHasScreenTrack(false);
              } else {
                throw new Error(
                  'Screen sharing is blocked inside this embedded frame. Enable microphone mixing, switch to Mic Only, or open Prime in a standalone browser tab.'
                );
              }
            } else {
              throw displayErr;
            }
          }
        }
      } else {
        setHasScreenTrack(false);
      }

      if (activeMode === 'mic_only' || includeMic || fellBackToMic) {
        try {
          micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
            },
          });
          streamsToTrack.push(micStream);
        } catch (micErr) {
          if (activeMode === 'mic_only' || fellBackToMic || !displayStream) {
            throw micErr;
          }
        }
      }

      streamsRef.current = streamsToTrack;

      // Mix available audio tracks via AudioContext
      const AudioCtx =
        window.AudioContext || (window as any).webkitAudioContext;
      const audioCtx: AudioContext = new AudioCtx();
      audioCtxRef.current = audioCtx;
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }

      const dest = audioCtx.createMediaStreamDestination();
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      let hasAnyAudio = false;

      if (displayStream && displayStream.getAudioTracks().length > 0) {
        const displayAudio = new MediaStream(displayStream.getAudioTracks());
        const source = audioCtx.createMediaStreamSource(displayAudio);
        source.connect(dest);
        source.connect(analyser);
        hasAnyAudio = true;
      }

      if (micStream && micStream.getAudioTracks().length > 0) {
        const source = audioCtx.createMediaStreamSource(micStream);
        source.connect(dest);
        source.connect(analyser);
        hasAnyAudio = true;
      }

      if (fellBackToMic) {
        setStatusMessage(
          'Screen sharing is blocked by the embedded preview frame — recording your microphone instead. Open Prime in a new tab to capture screen and tab audio.'
        );
      } else if (!hasAnyAudio && activeMode === 'screen_audio') {
        setStatusMessage(
          'Screen captured without an audio track. Enable "Share tab audio" or microphone for automatic transcription.'
        );
      }

      // Build combined video+audio stream (for local playback/download)
      const combinedTracks: MediaStreamTrack[] = [];
      if (displayStream) {
        displayStream.getVideoTracks().forEach((t) => combinedTracks.push(t));
      }
      if (hasAnyAudio) {
        dest.stream.getAudioTracks().forEach((t) => combinedTracks.push(t));
      }

      if (combinedTracks.length === 0) {
        throw new Error(
          'No video or audio track was returned by your browser. Please grant microphone or screen access and try again.'
        );
      }

      // Live preview (non-blocking play so hidden/autoplay policies never stall recording)
      if (videoPreviewRef.current && displayStream) {
        videoPreviewRef.current.srcObject = displayStream;
        videoPreviewRef.current.muted = true;
        videoPreviewRef.current.play().catch(() => {});
      }

      drawWaveform(analyser);

      const combinedStream = new MediaStream(combinedTracks);
      const preferredMimes = displayStream
        ? hasAnyAudio
          ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
          : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
        : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];

      const mainRecorder = createSafeRecorder(combinedStream, preferredMimes);
      mediaRecorderRef.current = mainRecorder;

      mainRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          videoChunksRef.current.push(e.data);
        }
      };

      mainStopPromiseRef.current = new Promise<Blob>((resolve) => {
        mainRecorder.onstop = () => {
          const fallbackType = displayStream ? 'video/webm' : 'audio/webm';
          const blob = new Blob(videoChunksRef.current, {
            type: mainRecorder.mimeType || fallbackType,
          });
          setRecordedBlob(blob);
          setRecordedMimeType(blob.type);
          const url = URL.createObjectURL(blob);
          setRecordedUrl(url);
          if (videoPreviewRef.current) {
            videoPreviewRef.current.srcObject = null;
          }
          resolve(blob);
        };
      });

      // Separate compact audio-only recorder for fast Gemini transcription upload
      audioStopPromiseRef.current = null;
      audioRecorderRef.current = null;
      if (hasAnyAudio) {
        try {
          const audioOnlyStream = new MediaStream(dest.stream.getAudioTracks());
          const audioRec = createSafeRecorder(
            audioOnlyStream,
            ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'],
            { audioBitsPerSecond: 32000 }
          );
          audioRecorderRef.current = audioRec;
          audioRec.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) {
              audioChunksRef.current.push(e.data);
            }
          };
          audioStopPromiseRef.current = new Promise<Blob | null>((resolve) => {
            audioRec.onstop = () => {
              const audioBlob = new Blob(audioChunksRef.current, {
                type: audioRec.mimeType || 'audio/webm',
              });
              recordedAudioBlobRef.current = audioBlob;
              resolve(audioBlob);
            };
          });
          audioRec.start(1000);
        } catch {
          audioRecorderRef.current = null;
          audioStopPromiseRef.current = null;
        }
      }

      // Stop gracefully if user stops screen share from browser chrome
      if (displayStream) {
        displayStream.getVideoTracks()[0]?.addEventListener('ended', () => {
          void stopRecording();
        });
      }

      mainRecorder.start(1000);
      startLiveSpeechRecognition();
      setRecState('recording');

      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      cleanupMediaResources();
      setRecState('idle');
      const rawMsg = String(err?.message || '');
      if (
        err?.name === 'NotAllowedError' &&
        !rawMsg.toLowerCase().includes('permissions policy') &&
        !rawMsg.toLowerCase().includes('disallowed')
      ) {
        setError(
          activeMode === 'screen_audio'
            ? 'Screen or microphone permission was cancelled. Allow access in your browser prompt or switch to Mic Only.'
            : 'Microphone permission was denied. Please allow microphone access in your browser settings.'
        );
      } else {
        setError(
          rawMsg || 'Permission to capture screen or microphone was denied.'
        );
      }
    } finally {
      setIsStarting(false);
    }
  };

  const pauseOrResumeRecording = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (recState === 'recording') {
      rec.pause();
      if (audioRecorderRef.current?.state === 'recording') {
        audioRecorderRef.current.pause();
      }
      stopSpeechRecognition();
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setRecState('paused');
    } else if (recState === 'paused') {
      rec.resume();
      if (audioRecorderRef.current?.state === 'paused') {
        audioRecorderRef.current.resume();
      }
      startLiveSpeechRecognition();
      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
      setRecState('recording');
    }
  };

  const stopRecording = async () => {
    stopSpeechRecognition();

    const waitPromises: Promise<unknown>[] = [];
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      if (mainStopPromiseRef.current) {
        waitPromises.push(mainStopPromiseRef.current);
      }
      mediaRecorderRef.current.stop();
    }
    if (
      audioRecorderRef.current &&
      audioRecorderRef.current.state !== 'inactive'
    ) {
      if (audioStopPromiseRef.current) {
        waitPromises.push(audioStopPromiseRef.current);
      }
      audioRecorderRef.current.stop();
    }

    if (waitPromises.length > 0) {
      await Promise.race([
        Promise.all(waitPromises),
        new Promise((resolve) => window.setTimeout(resolve, 2500)),
      ]);
    }

    cleanupMediaResources();
    setRecState('recorded');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setStatusMessage(null);
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
    }
    const url = URL.createObjectURL(file);
    setRecordedBlob(file);
    recordedAudioBlobRef.current = file;
    setRecordedUrl(url);
    setRecordedMimeType(file.type || 'audio/webm');
    setHasScreenTrack(file.type.startsWith('video/'));
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^/.]+$/, ''));
    }
    setRecState('recorded');
  };

  const handleSaveAndProcess = async () => {
    setError(null);
    setStatusMessage(null);
    setRecState('saving');

    const finalTitle =
      title.trim() ||
      `${formatPlatformName(platform)} Meeting — ${new Date().toLocaleDateString()}`;

    const audioBlob = recordedAudioBlobRef.current || recordedBlob;
    const manualAndLiveText = [liveCaptions.join(' '), manualNotes.trim()]
      .filter(Boolean)
      .join('\n\n');

    const MAX_UPLOAD_BYTES = 35 * 1024 * 1024;
    const canUploadAudio = Boolean(
      audioBlob && audioBlob.size > 0 && audioBlob.size <= MAX_UPLOAD_BYTES
    );

    if (audioBlob && audioBlob.size > MAX_UPLOAD_BYTES && !manualAndLiveText) {
      setRecState('recorded');
      setError(
        `Recording (${Math.round(audioBlob.size / (1024 * 1024))} MB) exceeds the 35 MB upload limit for direct server transcription. Download the recording or paste notes below.`
      );
      return;
    }

    try {
      let transcribedResult: TranscribeResponse | null = null;

      if (canUploadAudio || manualAndLiveText) {
        setStatusMessage(
          canUploadAudio
            ? 'Transcribing audio and extracting decisions & action items with Gemini...'
            : 'Structuring notes and action items with Gemini...'
        );
        const base64Audio =
          canUploadAudio && audioBlob ? await blobToBase64(audioBlob) : undefined;
        transcribedResult = await apiFetch<TranscribeResponse>('/api/transcribe', {
          method: 'POST',
          body: JSON.stringify({
            audioBase64: base64Audio,
            mimeType: audioBlob?.type || recordedMimeType || 'audio/webm',
            rawTranscript: manualAndLiveText || undefined,
            title: finalTitle,
            platform,
            durationSeconds: elapsedSeconds,
          }),
        });
      }

      const structured = transcribedResult?.structured ?? {
        summary:
          manualAndLiveText ||
          'Recording saved without an audio track or transcript notes.',
        participants: [],
        keyDecisions: [],
        topics: [],
        actionItems: [],
        segments: manualAndLiveText
          ? [{ speaker: 'Speaker 1', text: manualAndLiveText, timestampSeconds: 0 }]
          : [],
      };

      const nowIso = new Date().toISOString();
      let pgSaved: MeetingDetail | null = null;

      if (dbConfigured) {
        setStatusMessage('Saving your meeting notes and transcript...');
        try {
          const { meeting: createdPg } = await apiFetch<{ meeting: MeetingDetail }>(
            '/api/meetings',
            {
              method: 'POST',
              body: JSON.stringify({
                title: finalTitle,
                platform,
                meetingUrl: validMeetingUrl,
                botJoinStatus: 'completed',
                durationSeconds: elapsedSeconds,
                hasScreenRecording: hasScreenTrack,
                summary: structured.summary,
                participants: structured.participants,
                keyDecisions: structured.keyDecisions,
                topics: structured.topics,
                segments: structured.segments,
                actions: structured.actionItems,
              }),
            }
          );
          pgSaved = createdPg;
        } catch {
          // Proceed with Firestore persistence even if optional Postgres fails
        }
      } else {
        setStatusMessage('Saving transcript and notes to your meetings archive...');
      }

      const uid = auth.currentUser?.uid;
      let firestoreDocId: string | undefined;

      if (uid) {
        const docId = pgSaved ? `pg_${pgSaved.id}` : generateMeetingDocId();
        firestoreDocId = docId;
        const alreadyLive = liveFirestoreDocIdsRef.current.has(docId);

        const actionItemStrings = structured.actionItems
          .slice(0, 15)
          .map((item) => {
            const titleText = String(item.title || '').trim();
            if (!titleText) return '';
            const assigneeText =
              item.assignee && item.assignee !== 'Unassigned'
                ? ` — ${item.assignee}`
                : '';
            return `${titleText}${assigneeText}`.slice(0, 300);
          })
          .filter(Boolean);

        const participantsList = structured.participants
          .map((p) => String(p || '').trim().slice(0, 100))
          .filter(Boolean)
          .slice(0, 20);

        const keyDecisionsList = structured.keyDecisions
          .map((d) => String(d || '').trim().slice(0, 300))
          .filter(Boolean)
          .slice(0, 30);

        const topicsList = structured.topics
          .map((t) => String(t || '').trim().slice(0, 100))
          .filter(Boolean)
          .slice(0, 20);

        const durationMinutes = Math.min(
          1440,
          Math.max(0, Math.round((pgSaved?.durationSeconds ?? elapsedSeconds) / 60))
        );

        try {
          if (alreadyLive) {
            const updatePayload: Record<string, unknown> = {
              title: finalTitle.slice(0, 200),
              platform,
              durationMinutes,
              status: 'completed',
              actionItems: actionItemStrings,
              participants: participantsList,
              keyDecisions: keyDecisionsList,
              topics: topicsList,
              hasScreenRecording: hasScreenTrack,
              updatedAt: serverTimestamp(),
            };
            if (structured.summary) {
              updatePayload.summary = structured.summary.slice(0, 4000);
            }
            await updateDoc(doc(db, 'meetings', docId), updatePayload);
            liveFirestoreDocIdsRef.current.delete(docId);
          } else {
            const payload: Record<string, unknown> = {
              userId: uid,
              title: finalTitle.slice(0, 200),
              platform,
              scheduledAt: pgSaved?.recordedAt || nowIso,
              durationMinutes,
              status: 'completed',
              actionItems: actionItemStrings,
              participants: participantsList,
              keyDecisions: keyDecisionsList,
              topics: topicsList,
              hasScreenRecording: hasScreenTrack,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            if (validMeetingUrl) {
              payload.meetingUrl = validMeetingUrl.slice(0, 500);
            }
            if (structured.summary) {
              payload.summary = structured.summary.slice(0, 4000);
            }
            if (pgSaved && pgSaved.id > 0) {
              payload.postgresMeetingId = pgSaved.id;
            }
            await setDoc(doc(db, 'meetings', docId), payload);
          }
        } catch (fsErr) {
          handleFirestoreError(
            fsErr,
            alreadyLive ? OperationType.UPDATE : OperationType.CREATE,
            `meetings/${docId}`
          );
        }

        const cleanSegments = structured.segments
          .map((seg) => ({
            speaker:
              String(seg.speaker || 'Speaker 1').trim().slice(0, 100) || 'Speaker 1',
            text: String(seg.text || '').trim().slice(0, 8000),
            timestampSeconds: Math.min(
              86400,
              Math.max(0, Math.round(Number(seg.timestampSeconds) || 0))
            ),
          }))
          .filter((seg) => seg.text.length > 0)
          .slice(0, 10000);

        if (cleanSegments.length > 0) {
          try {
            for (let i = 0; i < cleanSegments.length; i += 400) {
              const chunk = cleanSegments.slice(i, i + 400);
              const batch = writeBatch(db);
              chunk.forEach((seg, offset) => {
                const seqIdx = i + offset;
                const segRef = doc(db, 'meetings', docId, 'segments', `seg_${seqIdx}`);
                batch.set(segRef, {
                  userId: uid,
                  meetingId: docId,
                  speaker: seg.speaker,
                  text: seg.text,
                  timestampSeconds: seg.timestampSeconds,
                  sequenceIndex: seqIdx,
                  createdAt: serverTimestamp(),
                });
              });
              await batch.commit();
            }
          } catch (fsErr) {
            handleFirestoreError(
              fsErr,
              OperationType.WRITE,
              `meetings/${docId}/segments`
            );
          }
        }
      }

      if (pgSaved) {
        onMeetingCreated(
          {
            ...pgSaved,
            firestoreId: firestoreDocId,
          },
          recordedUrl || undefined
        );
        return;
      }

      const syntheticMeetingId = -Date.now();
      const detailSegments: TranscriptSegment[] = structured.segments.map((seg, idx) => ({
        id: -(idx + 1),
        meetingId: syntheticMeetingId,
        speaker: seg.speaker || 'Speaker 1',
        text: seg.text,
        timestampSeconds: Math.max(0, Math.round(seg.timestampSeconds || 0)),
        createdAt: nowIso,
      }));
      const detailActions: ActionItem[] = structured.actionItems.map((item, idx) => ({
        id: -(idx + 1),
        meetingId: syntheticMeetingId,
        userId: 0,
        title: item.title,
        assignee: item.assignee || 'Unassigned',
        dueDate: item.dueDate ?? null,
        priority: item.priority || 'medium',
        completed: false,
        createdAt: nowIso,
        meetingTitle: finalTitle,
        meetingPlatform: platform,
      }));

      const localDetail: MeetingDetail = {
        id: syntheticMeetingId,
        firestoreId: firestoreDocId,
        userId: 0,
        title: finalTitle,
        platform,
        meetingUrl: validMeetingUrl,
        botJoinStatus: 'completed',
        durationSeconds: elapsedSeconds,
        participants: structured.participants,
        summary: structured.summary,
        keyDecisions: structured.keyDecisions,
        topics: structured.topics,
        hasScreenRecording: hasScreenTrack,
        shareToken: null,
        isPublic: false,
        recordedAt: nowIso,
        createdAt: nowIso,
        transcriptSegments: detailSegments,
        actionItems: detailActions,
      };

      onMeetingCreated(localDetail, recordedUrl || undefined);
    } catch (err: any) {
      setRecState('recorded');
      setStatusMessage(null);
      setError(
        err?.message || 'Unable to process meeting recording. Please try again.'
      );
    }
  };

  const handleDispatchBot = async () => {
    if (!validMeetingUrl) {
      setError('Paste a valid Zoom, Microsoft Teams, or Google Meet link for Prime to join.');
      return;
    }
    setError(null);
    setStatusMessage(null);
    setBotDispatching(true);

    const finalTitle =
      title.trim() ||
      `${formatPlatformName(platform)} Meeting — ${new Date().toLocaleDateString()}`;

    try {
      const res = await apiFetch<{
        meeting: MeetingDetail;
        bot: { id: string; status: string };
      }>('/api/meetings/join-bot', {
        method: 'POST',
        body: JSON.stringify({
          meetingUrl: validMeetingUrl,
          title: finalTitle,
          platform,
          botName: botName.trim() || 'Prime Notetaker',
        }),
      });

      const uid = auth.currentUser?.uid;
      if (uid) {
        const docId = `pg_${res.meeting.id}`;
        try {
          await setDoc(doc(db, 'meetings', docId), {
            userId: uid,
            title: res.meeting.title.slice(0, 200),
            platform: res.meeting.platform,
            meetingUrl: validMeetingUrl.slice(0, 500),
            scheduledAt: res.meeting.recordedAt || new Date().toISOString(),
            durationMinutes: 0,
            status: 'live',
            summary: 'Prime Notetaker bot is joining the live call.',
            actionItems: [],
            participants: [],
            postgresMeetingId: res.meeting.id,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          liveFirestoreDocIdsRef.current.add(docId);
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.CREATE, `meetings/${docId}`);
        }
      }

      setActiveBot({
        botId: res.bot.id,
        meetingId: res.meeting.id,
        status: res.bot.status || 'joining_call',
        isTerminal: false,
      });
      setStatusMessage('Prime bot dispatched to your meeting.');
    } catch (err: any) {
      setError(err?.message || 'Unable to send Prime bot to this meeting.');
    } finally {
      setBotDispatching(false);
    }
  };

  const handleLeaveBot = async () => {
    if (!activeBot) return;
    setError(null);
    try {
      await apiFetch(`/api/meetings/${activeBot.meetingId}/bot-leave`, {
        method: 'POST',
        body: JSON.stringify({ botId: activeBot.botId }),
      });
      setActiveBot((prev) => (prev ? { ...prev, status: 'call_ended' } : null));
    } catch (err: any) {
      setError(err?.message || 'Unable to instruct Prime bot to leave call.');
    }
  };

  const handleImportBotTranscript = async () => {
    if (!activeBot) return;
    setError(null);
    setBotImporting(true);
    try {
      const { meeting: processed } = await apiFetch<{ meeting: MeetingDetail }>(
        `/api/meetings/${activeBot.meetingId}/bot-import`,
        {
          method: 'POST',
          body: JSON.stringify({ botId: activeBot.botId }),
        }
      );

      const uid = auth.currentUser?.uid;
      if (uid) {
        const docId = `pg_${processed.id}`;
        const actionItemTitles = Array.isArray(processed.actionItems)
          ? processed.actionItems
              .slice(0, 15)
              .map((item) => {
                const titleText = String(item.title || '').trim();
                if (!titleText) return '';
                const assigneeText =
                  item.assignee && item.assignee !== 'Unassigned'
                    ? ` — ${item.assignee}`
                    : '';
                return `${titleText}${assigneeText}`.slice(0, 300);
              })
              .filter(Boolean)
          : [];
        const durationMinutes = Math.min(
          1440,
          Math.max(0, Math.round((processed.durationSeconds || 0) / 60))
        );
        const participantsList = Array.isArray(processed.participants)
          ? processed.participants.slice(0, 20).map((p) => String(p).slice(0, 100))
          : [];

        if (liveFirestoreDocIdsRef.current.has(docId)) {
          await updateDoc(doc(db, 'meetings', docId), {
            durationMinutes,
            status: 'completed',
            summary: (processed.summary || '').slice(0, 4000),
            actionItems: actionItemTitles,
            participants: participantsList,
            updatedAt: serverTimestamp(),
          });
          liveFirestoreDocIdsRef.current.delete(docId);
        } else {
          await setDoc(doc(db, 'meetings', docId), {
            userId: uid,
            title: processed.title.slice(0, 200),
            platform: processed.platform,
            scheduledAt: processed.recordedAt || new Date().toISOString(),
            durationMinutes,
            status: 'completed',
            summary: (processed.summary || '').slice(0, 4000),
            actionItems: actionItemTitles,
            participants: participantsList,
            postgresMeetingId: processed.id,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      setActiveBot(null);
      onMeetingCreated(processed);
    } catch (err: any) {
      setError(err?.message || 'Unable to import transcript from Prime bot.');
    } finally {
      setBotImporting(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Meeting Setup & Controls */}
      <div className="space-y-6 lg:col-span-5">
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Meeting Connection
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Paste a Zoom, Microsoft Teams, or Google Meet link to auto-detect platform and launch capture.
          </p>

          <div className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="meeting-title"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Meeting Title
              </label>
              <input
                id="meeting-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Weekly Product Sync"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="meeting-url"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Meeting Link (optional)
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  id="meeting-url"
                  type="url"
                  value={meetingUrl}
                  onChange={(e) => setMeetingUrl(e.target.value)}
                  placeholder="https://meet.google.com/abc-defg-hij"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                {validMeetingUrl && (
                  <a
                    href={validMeetingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                  >
                    <span>Join Call</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Platform
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                {(['zoom', 'teams', 'meet'] as PlatformType[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPlatform(p)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      platform === p
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {p === 'zoom' ? 'Zoom' : p === 'teams' ? 'Teams' : 'Google Meet'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Join &amp; Capture Mode
              </span>
              <div className="mt-1.5 grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                <button
                  type="button"
                  disabled={recState === 'recording' || recState === 'paused'}
                  onClick={() => setCaptureMode('screen_audio')}
                  className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    captureMode === 'screen_audio'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" />
                  <span>Screen</span>
                </button>
                <button
                  type="button"
                  disabled={recState === 'recording' || recState === 'paused'}
                  onClick={() => setCaptureMode('mic_only')}
                  className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    captureMode === 'mic_only'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  <Mic className="h-3.5 w-3.5" />
                  <span>Mic</span>
                </button>
                <button
                  type="button"
                  disabled={recState === 'recording' || recState === 'paused'}
                  onClick={() => setCaptureMode('bot')}
                  className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    captureMode === 'bot'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  <Bot className="h-3.5 w-3.5" />
                  <span>Prime Bot</span>
                </button>
                <button
                  type="button"
                  disabled={recState === 'recording' || recState === 'paused'}
                  onClick={() => setCaptureMode('upload')}
                  className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    captureMode === 'upload'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload</span>
                </button>
              </div>
            </div>

            {captureMode === 'screen_audio' && (
              <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={includeMic}
                  onChange={(e) => setIncludeMic(e.target.checked)}
                  disabled={recState === 'recording' || recState === 'paused'}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span>Also mix my microphone into the meeting audio</span>
              </label>
            )}

            {captureMode === 'bot' && (
              <div>
                <label
                  htmlFor="bot-display-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Bot Display Name in Call
                </label>
                <input
                  id="bot-display-name"
                  type="text"
                  maxLength={60}
                  value={botName}
                  onChange={(e) => setBotName(e.target.value)}
                  placeholder="Prime Notetaker"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            )}
          </div>

          <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
            {captureMode === 'upload' ? (
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center hover:border-blue-500 dark:border-slate-700">
                <Upload className="h-5 w-5 text-slate-400" />
                <span className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  Choose meeting recording (`.webm`, `.mp3`, `.wav`, `.mp4`)
                </span>
                <input
                  type="file"
                  accept="audio/*,video/*"
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </label>
            ) : captureMode === 'bot' ? (
              <div className="space-y-3">
                {botJoinEnabled === false && !activeBot && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                    <p className="font-medium text-slate-900 dark:text-white">
                      Cloud bot assistant not enabled on this workspace
                    </p>
                    <p className="mt-1 leading-relaxed">
                      Use free-forever Browser Capture right now to record your meeting screen, tab audio, and microphone directly from your browser.
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setCaptureMode('screen_audio')}
                        className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        Use Free Browser Capture
                      </button>
                      {launchUrls && (
                        <a
                          href={launchUrls.browserUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-slate-700 hover:underline dark:text-slate-200"
                        >
                          <span>Open Meeting Tab</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {!activeBot ? (
                  <button
                    type="button"
                    disabled={botDispatching || !validMeetingUrl || botJoinEnabled === false}
                    onClick={handleDispatchBot}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <Bot className="h-4 w-4" />
                    <span>
                      {botDispatching
                        ? 'Sending Prime to Call...'
                        : 'Send Prime Bot to Meeting'}
                    </span>
                  </button>
                ) : (
                  <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        Prime Bot Status
                      </span>
                      <span className="font-mono text-slate-600 dark:text-slate-300">
                        {activeBot.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    {activeBot.subCode && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Detail: {activeBot.subCode}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      {!activeBot.isTerminal && (
                        <button
                          type="button"
                          onClick={handleLeaveBot}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          Leave Call
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={botImporting}
                        onClick={handleImportBotTranscript}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                      >
                        {botImporting
                          ? 'Generating Notes...'
                          : 'Import Transcript & Save'}
                      </button>
                    </div>
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                  >
                    {error}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  {launchUrls && (recState === 'idle' || recState === 'recorded') && (
                    <a
                      href={launchUrls.browserUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700 whitespace-nowrap"
                    >
                      <ExternalLink className="h-4 w-4" />
                      <span>
                        {launchUrls.isZoomWebAdapted
                          ? 'Join Zoom in Browser'
                          : 'Join Call in Tab'}
                      </span>
                    </a>
                  )}

                  {(recState === 'idle' || recState === 'recorded') && (
                    <button
                      type="button"
                      disabled={isStarting}
                      onClick={() => startRecording()}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap"
                    >
                      <Play className="h-4 w-4" />
                      <span>
                        {isStarting
                          ? 'Starting Capture...'
                          : recState === 'recorded'
                            ? 'Record Again'
                            : 'Start Capture'}
                      </span>
                    </button>
                  )}

                  {(recState === 'recording' || recState === 'paused') && (
                    <>
                      <button
                        type="button"
                        onClick={pauseOrResumeRecording}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white whitespace-nowrap"
                      >
                        {recState === 'recording' ? (
                          <>
                            <Pause className="h-4 w-4" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-4 w-4" />
                            <span>Resume</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={stopRecording}
                        className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 transition-colors whitespace-nowrap"
                      >
                        <Square className="h-4 w-4" />
                        <span>Stop Capture</span>
                      </button>
                    </>
                  )}
                </div>

                {launchUrls?.isZoomWebAdapted && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Joining via Zoom Web lets Chrome share tab audio cleanly.{' '}
                    <a
                      href={launchUrls.directUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      Open Zoom desktop link instead
                    </a>
                    .
                  </p>
                )}

                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                  >
                    <p>{error}</p>
                    {iframeDisplayBlocked && (
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => startRecording('mic_only')}
                          className="font-semibold text-blue-700 hover:underline dark:text-blue-400"
                        >
                          Record with Mic Only
                        </button>
                        <a
                          href={typeof window !== 'undefined' ? window.location.href : '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-slate-700 hover:underline dark:text-slate-200"
                        >
                          <span>Open in New Tab</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    )}
                  </div>
                )}

                {statusMessage && !error && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
                    <p>{statusMessage}</p>
                    {iframeDisplayBlocked && (
                      <a
                        href={typeof window !== 'undefined' ? window.location.href : '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1.5 inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline dark:text-blue-300"
                      >
                        <span>Open in New Tab for Screen Capture</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span>Prefer one-click capture from any call tab?</span>
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await fetch('/api/extension/download');
                  if (!res.ok) throw new Error('Extension download failed.');
                  const blob = await res.blob();
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'prime-chrome-extension.zip';
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                } catch (err: any) {
                  setError(err?.message || 'Unable to download extension archive.');
                }
              }}
              className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline dark:text-blue-400 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download Chrome Extension (.zip)</span>
            </button>
          </div>
        </div>

        {/* Manual / Live Notes Scratchpad */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <label
            htmlFor="manual-notes"
            className="block font-display text-sm font-semibold text-slate-900 dark:text-white"
          >
            Additional Notes or Transcript Paste
          </label>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Optional context or pasted transcript text combined with your audio when generating notes.
          </p>
          <textarea
            id="manual-notes"
            rows={4}
            value={manualNotes}
            onChange={(e) => setManualNotes(e.target.value)}
            placeholder="Add agenda items, speaker names, or paste raw meeting notes..."
            className="mt-3 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
        </div>
      </div>

      {/* Right: Live Screen & Audio Preview + Save */}
      <div className="space-y-6 lg:col-span-7">
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Capture Monitor
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {recState === 'recording'
                  ? 'Recording active'
                  : recState === 'paused'
                    ? 'Recording paused'
                    : recState === 'recorded'
                      ? 'Capture ready to transcribe & save'
                      : recState === 'saving'
                        ? 'Processing notes...'
                        : 'Idle — ready to join & record'}
              </p>
            </div>
            <div className="font-mono text-lg font-semibold text-slate-900 dark:text-white tabular-nums">
              {formatDuration(elapsedSeconds)}
            </div>
          </div>

          {geminiConfigured === false && (
            <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              Automatic AI transcription is currently unavailable in this environment. You can still record audio and screen, download your recording, and save live captions or manual notes.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
            >
              {error}
            </div>
          )}

          {statusMessage && (
            <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
              {statusMessage}
            </div>
          )}

          {/* Screen Preview or Playback */}
          <div className="mt-4 overflow-hidden rounded-lg border border-slate-200 bg-slate-950 dark:border-slate-800">
            {recordedUrl && recState !== 'recording' && recState !== 'paused' ? (
              hasScreenTrack ? (
                <video
                  src={recordedUrl}
                  controls
                  className="aspect-video w-full bg-black"
                />
              ) : (
                <div className="p-6">
                  <audio src={recordedUrl} controls className="w-full" />
                </div>
              )
            ) : (
              <video
                ref={videoPreviewRef}
                autoPlay
                playsInline
                muted
                className={`aspect-video w-full object-contain ${
                  hasScreenTrack &&
                  (recState === 'recording' || recState === 'paused')
                    ? 'block'
                    : 'hidden'
                }`}
              />
            )}

            {recState === 'idle' && !recordedUrl && (
              <div className="flex aspect-video flex-col items-center justify-center px-6 text-center text-slate-400">
                <Monitor className="h-8 w-8 text-slate-500" />
                <p className="mt-3 text-sm font-medium text-slate-300">
                  Live screen and audio monitor
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  When selecting a browser tab in the screen picker, enable &quot;Share tab audio&quot; to record all remote Zoom, Teams, or Meet participants.
                </p>
              </div>
            )}

            {!hasScreenTrack &&
              (recState === 'recording' || recState === 'paused') && (
                <div className="flex aspect-video flex-col items-center justify-center px-6 text-center text-slate-300">
                  <Mic className="h-8 w-8 text-blue-500" />
                  <p className="mt-3 text-sm font-medium">
                    Microphone capture active
                  </p>
                </div>
              )}
          </div>

          {/* Live Audio Waveform */}
          <div className="mt-4">
            <canvas
              ref={canvasRef}
              width={640}
              height={64}
              className="h-16 w-full rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950"
            />
          </div>

          {/* Live SpeechRecognition preview lines */}
          {liveCaptions.length > 0 && (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Live Caption Preview
              </p>
              <div className="mt-2 max-h-32 space-y-1.5 overflow-y-auto text-xs text-slate-700 dark:text-slate-300">
                {liveCaptions.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            </div>
          )}

          {/* Post-Recording Actions */}
          {(recordedBlob || manualNotes.trim() || liveCaptions.length > 0) &&
            recState !== 'recording' &&
            recState !== 'paused' && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 dark:border-slate-800">
                {recordedUrl ? (
                  <a
                    href={recordedUrl}
                    download={`${(title.trim() || 'prime-meeting').toLowerCase().replace(/\s+/g, '-')}.webm`}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download Recording</span>
                  </a>
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  onClick={handleSaveAndProcess}
                  disabled={recState === 'saving'}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <span>
                    {recState === 'saving'
                      ? 'Generating Notes...'
                      : 'Generate Notes & Save'}
                  </span>
                </button>
              </div>
            )}
        </div>
      </div>
    </div>
  );
}
