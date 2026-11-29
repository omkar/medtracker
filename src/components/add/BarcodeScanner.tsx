"use client";

import { useEffect, useRef, useState } from "react";
import { secondaryAction, quietAction } from "@/components/shell/styles";

/**
 * Live camera barcode reader for product boxes and bottles (UPC-A / EAN-13).
 * Uses the browser's own BarcodeDetector where it reads these formats
 * (Chrome on Android) and the zxing-wasm ponyfill elsewhere (iPhone Safari).
 * Frames are read in the browser and never uploaded; only the decoded number
 * leaves this component.
 */

type Detector = { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> };
const FORMATS = ["upc_a", "ean_13", "upc_e", "ean_8"];

async function makeDetector(): Promise<Detector> {
  const native = (globalThis as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
  if (native && (await native.getSupportedFormats()).some((f) => FORMATS.includes(f))) return new native({ formats: FORMATS });
  const { BarcodeDetector } = await import("barcode-detector/ponyfill");
  return new BarcodeDetector({ formats: FORMATS as never }) as unknown as Detector;
}

export function BarcodeScanner({ onCode, label = "Scan a supplement barcode" }: {
  onCode: (code: string) => void;
  /** The button's words; the bottle check asks for "the barcode on your bottle". */
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        const video = videoRef.current;
        if (!video || stopped) return;
        video.srcObject = stream;
        await video.play();
        const detector = await makeDetector();
        const tick = async () => {
          if (stopped) return;
          const [found] = await detector.detect(video).catch(() => []);
          if (found?.rawValue) {
            setOpen(false);
            onCode(found.rawValue);
            return;
          }
          timer = setTimeout(() => void tick(), 200);
        };
        void tick();
      } catch {
        setError("The camera isn't available here. Type the number printed under the barcode instead.");
        setOpen(false);
      }
    })();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [open, onCode]);

  return (
    <div className="flex flex-col gap-2">
      {open ? (
        <div className="flex flex-col gap-2" data-testid="barcode-scanner">
          <video ref={videoRef} muted playsInline className="aspect-[4/3] w-full rounded-lg bg-foreground object-cover" aria-label="Camera view" />
          <p className="text-sm text-muted-foreground">Hold the barcode on the bottle inside the frame.</p>
          <button type="button" className={`${quietAction} self-start`} onClick={() => setOpen(false)}>Stop scanning</button>
        </div>
      ) : (
        <button type="button" data-testid="scan-barcode" className={`${secondaryAction} self-start`} onClick={() => { setError(null); setOpen(true); }}>
          {label}
        </button>
      )}
      {error && <p role="status" className="text-sm text-muted-foreground">{error}</p>}
    </div>
  );
}
