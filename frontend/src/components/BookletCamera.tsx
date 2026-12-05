import { useEffect, useRef, useState } from 'react';
import { fmt, type Dict } from '../i18n';
import { Button, Icon } from './ui';

const pageAspect = 3 / 4;

export function BookletCamera({ copy, onBack, onChoose, onScan }: {
  copy: Dict['ui'];
  onBack: () => void;
  onChoose: () => void;
  onScan: (photos: File[]) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<'camera' | 'photo' | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!navigator.mediaDevices?.getUserMedia || !video) {
      setError('camera');
      return;
    }
    let stopped = false;
    let stream: MediaStream | undefined;
    void navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    }).then((result) => {
      stream = result;
      if (stopped) result.getTracks().forEach((track) => track.stop());
      else video.srcObject = result;
    }).catch(() => {
      if (!stopped) setError('camera');
    });
    return () => {
      stopped = true;
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    };
  }, []);

  function capture() {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight || capturing) return;
    const canvas = document.createElement('canvas');
    // Match the portrait frame shown in the viewfinder, even on a widescreen camera.
    canvas.width = Math.floor(Math.min(video.videoWidth, video.videoHeight * pageAspect));
    canvas.height = Math.floor(canvas.width / pageAspect);
    const context = canvas.getContext('2d');
    if (!context) {
      setError('photo');
      return;
    }
    setError(null);
    setCapturing(true);
    const left = (video.videoWidth - canvas.width) / 2;
    const top = (video.videoHeight - canvas.height) / 2;
    context.drawImage(video, left, top, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (blob) {
        const photo = new File([blob], `booklet-${crypto.randomUUID()}.jpg`, { type: blob.type });
        setPhotos((current) => [...current, photo]);
      } else setError('photo');
      setCapturing(false);
    }, 'image/jpeg', 0.95);
  }

  return (
    <div className="scroll-quiet min-h-0 overflow-y-auto px-7 py-5">
      <p className="mb-3 text-[13px] text-muted">{copy.scanCameraHint}</p>
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        onPlaying={() => setReady(true)}
        aria-label={copy.scanCamera}
        className="mx-auto block aspect-[3/4] w-[min(38vh,300px)] max-w-full rounded-2xl bg-surface object-cover"
      />
      {error && <p role="alert" className="mt-3 text-sm text-review">{error === 'camera' ? copy.scanCameraError : copy.scanCaptureError}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button onClick={onBack}>{copy.card.cancel}</Button>
        {error === 'camera' && <Button onClick={onChoose}>{copy.scanChoose}</Button>}
        <span aria-live="polite" className="mr-auto text-[13px] tabular-nums text-muted">{fmt(copy.scanCaptured, { n: photos.length })}</span>
        <Button onClick={capture} disabled={!ready || capturing}><Icon.scan />{copy.scanCapture}</Button>
        <Button variant="solid" disabled={photos.length === 0 || capturing} onClick={() => onScan(photos)}>
          {copy.scanReadPhotos}
        </Button>
      </div>
    </div>
  );
}
