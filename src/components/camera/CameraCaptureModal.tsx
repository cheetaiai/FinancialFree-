import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'motion/react';
import {
  Camera,
  Video,
  Square,
  RefreshCw,
  Check,
  ShieldCheck,
  Upload,
  Download,
  Mic,
  MicOff,
  Sparkles
} from 'lucide-react';
import { LiquidModal } from '../ui/LiquidModal';
import { LiquidSkeleton } from '../ui/LiquidSkeleton';

interface CameraCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (imageDataUrl: string) => void;
  title?: string;
}

type CaptureMode = 'photo' | 'video';

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  isOpen,
  onClose,
  onCapture,
  title = 'AI Camera & Video: Product Pack, MRP & Bill Capture'
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playbackVideoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileFallbackRef = useRef<HTMLInputElement>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);
  const nativeVideoInputRef = useRef<HTMLInputElement>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [mode, setMode] = useState<CaptureMode>('photo');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [includeAudio, setIncludeAudio] = useState<boolean>(true);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [recordedVideoUrl, setRecordedVideoUrl] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isShutterActive, setIsShutterActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStreamLoading, setIsStreamLoading] = useState(false);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);

  const stopRecordingTimer = useCallback(() => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  }, []);

  const stopCamera = useCallback(() => {
    stopRecordingTimer();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);

    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach(track => {
          track.stop();
          track.enabled = false;
        });
      } catch {}
      streamRef.current = null;
    }
    setStream(null);

    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      } catch {}
    }
    setIsVideoPlaying(false);
  }, [stopRecordingTimer]);

  const attachStreamToVideo = useCallback((mediaStream: MediaStream) => {
    const el = videoRef.current;
    if (!el) return;
    try {
      el.setAttribute('playsinline', 'true');
      el.setAttribute('webkit-playsinline', 'true');
      el.playsInline = true;
      el.muted = true;
      el.defaultMuted = true;
      el.autoplay = true;
      if (el.srcObject !== mediaStream) {
        el.srcObject = mediaStream;
      }

      const attemptPlay = () => {
        const playPromise = el.play();
        if (playPromise !== undefined) {
          playPromise
            .then(() => {
              if (el.videoWidth > 0 && el.readyState >= 2) {
                setIsVideoPlaying(true);
              }
            })
            .catch(() => {
              if (el.videoWidth > 0 && el.readyState >= 2) {
                setIsVideoPlaying(true);
              }
            });
        }
      };

      mediaStream.getVideoTracks().forEach((track) => {
        track.onunmute = () => {
          attemptPlay();
        };
      });

      attemptPlay();
    } catch (e) {
      console.warn('Error attaching media stream:', e);
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError(null);
    setIsVideoPlaying(false);
    setIsStreamLoading(true);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Live browser camera is unavailable in this mode. Use Phone Camera / Video or Gallery below.');
      setIsStreamLoading(false);
      return;
    }

    const wantAudio = mode === 'video' && includeAudio;

    const tryGetStream = async (constraints: MediaStreamConstraints) => {
      return await navigator.mediaDevices.getUserMedia(constraints);
    };

    try {
      let mediaStream: MediaStream | null = null;
      try {
        mediaStream = await tryGetStream({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
          audio: wantAudio
        });
      } catch {
        // Retry without audio or strict resolution
        try {
          mediaStream = await tryGetStream({
            video: { facingMode: { ideal: facingMode } },
            audio: false
          });
        } catch {
          mediaStream = await tryGetStream({ video: true, audio: false });
        }
      }

      if (!mediaStream) {
        throw new Error('Could not acquire camera stream');
      }

      streamRef.current = mediaStream;
      setStream(mediaStream);
      setIsStreamLoading(false);
      attachStreamToVideo(mediaStream);
    } catch (err: any) {
      setIsStreamLoading(false);
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError' || err?.name === 'SecurityError') {
        setCameraError('Camera permission was blocked. Allow camera in browser settings or tap "Open Phone Camera" below.');
      } else {
        setCameraError(err?.message || 'Unable to initialize camera stream. Use Phone Camera or Gallery upload below.');
      }
    }
  }, [facingMode, mode, includeAudio, stopCamera, attachStreamToVideo]);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setCapturedPhoto(null);
      if (recordedVideoUrl) {
        URL.revokeObjectURL(recordedVideoUrl);
        setRecordedVideoUrl(null);
      }
      setCameraError(null);
      return;
    }

    if (!capturedPhoto && !recordedVideoUrl) {
      startCamera();
    }

    return () => {
      stopCamera();
    };
  }, [isOpen, facingMode, mode, includeAudio]);

  // Ensure video element receives active MediaStream & flips playing state as soon as frames paint
  useEffect(() => {
    if (!stream || !isOpen || capturedPhoto || recordedVideoUrl) return;
    attachStreamToVideo(stream);

    const frameWatcher = setInterval(() => {
      const el = videoRef.current;
      if (el && el.videoWidth > 0 && el.readyState >= 2) {
        setIsVideoPlaying(true);
        clearInterval(frameWatcher);
      }
    }, 180);

    return () => clearInterval(frameWatcher);
  }, [stream, isOpen, capturedPhoto, recordedVideoUrl, attachStreamToVideo]);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      if (recordedVideoUrl) {
        URL.revokeObjectURL(recordedVideoUrl);
      }
    };
  }, [recordedVideoUrl]);

  const setVideoElementRef = useCallback(
    (el: HTMLVideoElement | null) => {
      videoRef.current = el;
      if (el && streamRef.current) {
        attachStreamToVideo(streamRef.current);
      }
    },
    [attachStreamToVideo]
  );

  const toggleFacingMode = () => {
    setFacingMode(prev => (prev === 'environment' ? 'user' : 'environment'));
  };

  const takePhoto = async () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.videoWidth === 0 || video.videoHeight === 0) {
      try {
        await video.play();
      } catch {}
    }

    if (video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError('Camera frame is still initializing. Tap "Tap to Resume Live Feed" or "Phone Cam" below.');
      return;
    }

    setIsShutterActive(true);
    setTimeout(() => setIsShutterActive(false), 180);

    const canvas = canvasRef.current || document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setCapturedPhoto(dataUrl);
    stopCamera();
  };

  const startVideoRecording = () => {
    const activeStream = streamRef.current;
    if (!activeStream || typeof MediaRecorder === 'undefined') {
      setCameraError('Video recording is not supported in this browser view. Try native Phone Video Capture below.');
      return;
    }

    try {
      recordedChunksRef.current = [];
      const mimeTypes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
      const chosenMime = mimeTypes.find(m => {
        try {
          return MediaRecorder.isTypeSupported(m);
        } catch {
          return false;
        }
      });

      const recorder = chosenMime
        ? new MediaRecorder(activeStream, { mimeType: chosenMime })
        : new MediaRecorder(activeStream);

      recorder.ondataavailable = (e: BlobEvent) => {
        if (e.data && e.data.size > 0) {
          recordedChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        stopRecordingTimer();
        setIsRecording(false);
        if (recordedChunksRef.current.length > 0) {
          const blob = new Blob(recordedChunksRef.current, { type: chosenMime || 'video/webm' });
          const url = URL.createObjectURL(blob);
          setRecordedVideoUrl(url);
          stopCamera();
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);
      stopRecordingTimer();
      recordTimerRef.current = setInterval(() => {
        setRecordingSeconds(prev => prev + 1);
      }, 1000);
    } catch (err: any) {
      setCameraError(err?.message || 'Unable to start video recording.');
    }
  };

  const stopVideoRecording = () => {
    stopRecordingTimer();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
    setIsRecording(false);
  };

  const extractFrameFromRecordedVideo = () => {
    const pv = playbackVideoRef.current;
    if (!pv) return;
    const canvas = canvasRef.current || document.createElement('canvas');
    canvas.width = pv.videoWidth || 1280;
    canvas.height = pv.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(pv, 0, 0, canvas.width, canvas.height);
    const frameDataUrl = canvas.toDataURL('image/jpeg', 0.9);
    onCapture(frameDataUrl);
    onClose();
  };

  const downloadRecordedVideo = () => {
    if (!recordedVideoUrl) return;
    const a = document.createElement('a');
    a.href = recordedVideoUrl;
    a.download = `financialfree_video_${Date.now()}.webm`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const retakeCapture = () => {
    setCapturedPhoto(null);
    if (recordedVideoUrl) {
      URL.revokeObjectURL(recordedVideoUrl);
      setRecordedVideoUrl(null);
    }
    startCamera();
  };

  const confirmPhoto = () => {
    if (capturedPhoto) {
      onCapture(capturedPhoto);
      onClose();
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type.startsWith('video/')) {
      const url = URL.createObjectURL(file);
      setRecordedVideoUrl(url);
      stopCamera();
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setCapturedPhoto(result);
      stopCamera();
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  return (
    <LiquidModal isOpen={isOpen} onClose={onClose} title={title} maxWidth="lg">
      <div className="space-y-3.5">
        {/* Top Mode & Security Strip */}
        <div className="flex items-center justify-between gap-2 flex-wrap p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-xs">
          <div className="flex items-center gap-2 text-emerald-950 dark:text-emerald-200">
            <ShieldCheck size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="text-[11px] sm:text-xs font-semibold">
              {mode === 'photo'
                ? 'Capture product MRP tag, back label, or store bill for AI scan.'
                : 'Record product inspection video or bill clip, then extract frame for AI.'}
            </span>
          </div>

          {!capturedPhoto && !recordedVideoUrl && (
            <div className="inline-flex rounded-xl p-0.5 bg-slate-200/80 dark:bg-slate-800 border border-slate-300/60 dark:border-white/10">
              <button
                type="button"
                onClick={() => setMode('photo')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all ${
                  mode === 'photo'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                <Camera size={12} />
                <span>Photo</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('video')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all ${
                  mode === 'video'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                <Video size={12} />
                <span>Video</span>
              </button>
            </div>
          )}
        </div>

        {/* Viewfinder Window */}
        <div className="relative rounded-2xl sm:rounded-3xl overflow-hidden bg-slate-950 border border-slate-700/60 shadow-xl aspect-[4/3] flex items-center justify-center">
          {isShutterActive && (
            <motion.div
              initial={{ opacity: 0.95 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="absolute inset-0 bg-white z-30 pointer-events-none"
            />
          )}

          {capturedPhoto ? (
            <div className="relative w-full h-full">
              <img
                src={capturedPhoto}
                alt="Captured receipt"
                className="w-full h-full object-contain bg-black/80"
              />
              <div className="absolute top-3 left-3 px-3 py-1 rounded-full bg-emerald-600/90 text-white text-[11px] font-bold backdrop-blur-md flex items-center gap-1 shadow-md">
                <Check size={13} />
                <span>Photo Ready for AI Scan</span>
              </div>
            </div>
          ) : recordedVideoUrl ? (
            <div className="relative w-full h-full bg-black flex items-center justify-center">
              <video
                ref={playbackVideoRef}
                src={recordedVideoUrl}
                controls
                playsInline
                className="w-full h-full object-contain"
              />
              <div className="absolute top-3 left-3 px-3 py-1 rounded-full bg-rose-600/90 text-white text-[11px] font-bold backdrop-blur-md flex items-center gap-1 shadow-md">
                <Video size={13} />
                <span>Recorded Video ({formatDuration(recordingSeconds)})</span>
              </div>
            </div>
          ) : (
            <div className="relative w-full h-full flex items-center justify-center">
              <video
                ref={setVideoElementRef}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={(e) => {
                  const vid = e.currentTarget;
                  vid.play().then(() => {
                    if (vid.videoWidth > 0) setIsVideoPlaying(true);
                  }).catch(() => {});
                }}
                onLoadedData={(e) => {
                  if (e.currentTarget.videoWidth > 0) setIsVideoPlaying(true);
                }}
                onCanPlay={(e) => {
                  if (e.currentTarget.videoWidth > 0) setIsVideoPlaying(true);
                }}
                onPlaying={(e) => {
                  if (e.currentTarget.videoWidth > 0) setIsVideoPlaying(true);
                }}
                className={`w-full h-full object-cover transition-opacity duration-300 ${
                  stream && isVideoPlaying ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {stream && !isVideoPlaying && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-5 text-center bg-slate-900/90 backdrop-blur-md space-y-3">
                  <LiquidSkeleton className="w-20 h-20 rounded-3xl" />
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-white">Starting Live Camera Frames...</div>
                    <p className="text-[11px] text-slate-400 max-w-xs">
                      If preview stays paused on Android Chrome, tap below or open native Phone Cam.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap justify-center">
                    <button
                      type="button"
                      onClick={() => attachStreamToVideo(stream)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md cursor-pointer"
                    >
                      Tap to Resume Live Feed
                    </button>
                    <button
                      type="button"
                      onClick={() => nativeCameraInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-white/15 cursor-pointer"
                    >
                      Open Phone Cam
                    </button>
                  </div>
                </div>
              )}

              {stream && (
                <>
                  <div className="absolute inset-4 sm:inset-6 pointer-events-none border border-emerald-400/40 rounded-2xl">
                    <div className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-emerald-400"></div>
                    <div className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-emerald-400"></div>
                    <div className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-emerald-400"></div>
                    <div className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-emerald-400"></div>
                  </div>

                  <div className="absolute top-3 right-3 z-20 flex items-center gap-2">
                    {mode === 'video' && !isRecording && (
                      <button
                        type="button"
                        onClick={() => setIncludeAudio(a => !a)}
                        className={`p-2 rounded-full backdrop-blur-md transition-all shadow-md cursor-pointer ${
                          includeAudio ? 'bg-emerald-600/80 text-white' : 'bg-black/60 text-slate-300'
                        }`}
                        title={includeAudio ? 'Microphone Enabled' : 'Microphone Muted'}
                      >
                        {includeAudio ? <Mic size={14} /> : <MicOff size={14} />}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={toggleFacingMode}
                      disabled={isRecording}
                      className="p-2 rounded-full bg-black/60 hover:bg-black/80 text-white backdrop-blur-md transition-all shadow-md cursor-pointer disabled:opacity-40"
                      title="Switch Camera (Front/Back)"
                    >
                      <RefreshCw size={14} />
                    </button>
                  </div>

                  <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-black/65 text-white text-[10px] backdrop-blur-md font-mono flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isRecording ? 'bg-rose-500 animate-ping' : 'bg-emerald-400 animate-pulse'
                      }`}
                    />
                    <span>
                      {isRecording
                        ? `REC ${formatDuration(recordingSeconds)}`
                        : isVideoPlaying
                        ? `Live ${mode === 'video' ? 'Video' : 'Camera'} Ready`
                        : 'Connecting Feed...'}
                    </span>
                  </div>
                </>
              )}

              {!stream && (
                <div className="absolute inset-0 p-5 text-center text-slate-300 flex flex-col items-center justify-center bg-slate-900/95 z-10">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mb-3">
                    {mode === 'video' ? (
                      <Video size={24} className={isStreamLoading ? 'animate-pulse' : ''} />
                    ) : (
                      <Camera size={24} className={isStreamLoading ? 'animate-pulse' : ''} />
                    )}
                  </div>
                  <h4 className="text-sm font-bold text-white mb-1">
                    {isStreamLoading ? 'Starting Device Camera…' : 'Device Camera & Video Access'}
                  </h4>
                  <p className="text-xs text-slate-400 mb-4 max-w-xs leading-relaxed">
                    {cameraError || 'Allow camera permission or launch your native phone camera below.'}
                  </p>

                  <div className="flex flex-col gap-2 w-full max-w-xs">
                    <button
                      type="button"
                      onClick={() => nativeCameraInputRef.current?.click()}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-md"
                    >
                      <Camera size={14} />
                      <span>Open Phone Camera (Photo)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => nativeVideoInputRef.current?.click()}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-md"
                    >
                      <Video size={14} />
                      <span>Record with Phone Camera (Video)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => fileFallbackRef.current?.click()}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer border border-white/10"
                    >
                      <Upload size={14} />
                      <span>Choose Photo / Video from Files</span>
                    </button>

                    <button
                      type="button"
                      onClick={startCamera}
                      className="text-[11px] text-emerald-400 hover:underline font-semibold py-1 cursor-pointer"
                    >
                      ↻ Retry Live Viewfinder
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <canvas ref={canvasRef} className="hidden" />
          <input
            ref={nativeCameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleFileUpload}
          />
          <input
            ref={nativeVideoInputRef}
            type="file"
            accept="video/*"
            capture="environment"
            className="hidden"
            onChange={handleFileUpload}
          />
          <input
            ref={fileFallbackRef}
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={handleFileUpload}
          />
        </div>

        {/* Bottom Controls */}
        <div className="flex items-center justify-between pt-1 gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => nativeCameraInputRef.current?.click()}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 flex items-center gap-1.5 cursor-pointer"
            >
              <Camera size={13} className="text-emerald-500" />
              <span>Phone Cam</span>
            </button>
            <button
              type="button"
              onClick={() => fileFallbackRef.current?.click()}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 flex items-center gap-1.5 cursor-pointer"
            >
              <Upload size={13} className="text-blue-500" />
              <span>Gallery</span>
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {capturedPhoto ? (
              <>
                <button
                  type="button"
                  onClick={retakeCapture}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer border border-slate-300 dark:border-white/10"
                >
                  Retake
                </button>
                <button
                  type="button"
                  onClick={confirmPhoto}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md cursor-pointer"
                >
                  <Sparkles size={14} />
                  <span>Analyze with AI</span>
                </button>
              </>
            ) : recordedVideoUrl ? (
              <>
                <button
                  type="button"
                  onClick={retakeCapture}
                  className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer border border-slate-300 dark:border-white/10"
                >
                  Retake
                </button>
                <button
                  type="button"
                  onClick={downloadRecordedVideo}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Download size={13} />
                  <span>Save Video</span>
                </button>
                <button
                  type="button"
                  onClick={extractFrameFromRecordedVideo}
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold text-xs flex items-center gap-1.5 shadow-md cursor-pointer"
                >
                  <Sparkles size={13} />
                  <span>Scan Video Frame</span>
                </button>
              </>
            ) : mode === 'photo' ? (
              <button
                type="button"
                onClick={takePhoto}
                disabled={!stream}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Camera size={14} />
                <span>Capture Snapshot</span>
              </button>
            ) : isRecording ? (
              <button
                type="button"
                onClick={stopVideoRecording}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-md flex items-center gap-1.5 cursor-pointer animate-pulse"
              >
                <Square size={13} />
                <span>Stop Recording ({formatDuration(recordingSeconds)})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={startVideoRecording}
                disabled={!stream}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white font-bold text-xs shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Video size={14} />
                <span>Start Video Record</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </LiquidModal>
  );
};
