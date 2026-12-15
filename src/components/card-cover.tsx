import { useEffect, useRef, useState } from "react";
import type { Cover } from "../lib/catalog";
import { Scenery } from "./identity";

function draw(context: CanvasRenderingContext2D, bitmap: ImageBitmap, box: DOMRectReadOnly) {
  // Match object-fit: cover at the screen's pixel density without enlarging a small source.
  const scale = Math.min(
    1,
    window.devicePixelRatio * Math.max(box.width / bitmap.width, box.height / bitmap.height),
  );
  const { canvas } = context;
  canvas.width = Math.ceil(bitmap.width * scale);
  canvas.height = Math.ceil(bitmap.height * scale);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
}

// A workspace contains one private WebP per screenshot, also used for the wide banner.
// Keep only a card-sized bitmap on screen and leave the saved image untouched.
function Screenshot({ cover, screenshot }: { cover: Cover; screenshot: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);
  useEffect(() => {
    if (fallback) return;
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (
      !canvas ||
      !context ||
      !window.createImageBitmap ||
      !window.ResizeObserver ||
      !window.IntersectionObserver
    ) {
      setFallback(true);
      return;
    }

    let revision = 0;
    let timer: number;
    const resize = new ResizeObserver(([{ contentRect }]) => {
      const current = ++revision;
      window.clearTimeout(timer);
      if (!contentRect.width || !contentRect.height) return;
      const paint = async () => {
        let bitmap: ImageBitmap | undefined;
        try {
          const bytes = Uint8Array.from(atob(screenshot), (c) => c.charCodeAt(0));
          bitmap = await createImageBitmap(new Blob([bytes], { type: "image/webp" }));
          if (current === revision) draw(context, bitmap, contentRect);
        } catch {
          if (current === revision) setFallback(true);
        } finally {
          bitmap?.close();
        }
      };
      // Draw the first frame immediately, then wait for a resize to settle.
      if (canvas.width) timer = window.setTimeout(paint, 100);
      else void paint();
    });
    const visibility = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          resize.observe(canvas);
          visibility.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    visibility.observe(canvas);
    return () => {
      revision++;
      window.clearTimeout(timer);
      resize.disconnect();
      visibility.disconnect();
    };
  }, [fallback, screenshot]);

  if (fallback) return <Scenery cover={cover} screenshot={screenshot} />;
  return <canvas className="scenery" width={0} height={0} ref={ref} />;
}

export function CardCover({ cover, screenshot }: { cover: Cover; screenshot?: string }) {
  if (screenshot) return <Screenshot key={screenshot} cover={cover} screenshot={screenshot} />;
  return (
    <img
      alt=""
      className="scenery"
      width={480}
      height={169}
      loading="lazy"
      sizes="auto, 480px"
      srcSet={`/covers/${cover}-480.webp 480w, /covers/${cover}-768.webp 768w, /covers/${cover}.webp 1080w`}
      src={`/covers/${cover}-480.webp`}
    />
  );
}
