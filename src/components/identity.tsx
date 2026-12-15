import Image from "next/image";
import type { Cover } from "../lib/catalog";

export function Logo() {
  return (
    <span className="logo">
      <Image src="/brand/mark.svg" loading="eager" width="32" height="32" alt="" />
      Kolek
    </span>
  );
}

const symbols = {
  forest: (
    <path d="M22 4C8 3 2 9 3 16l2.4 1A17 17 0 0 1 17 8C9 12 4 17 2 22h3l2.5-4C18 22 22 14 22 4Z" />
  ),
  mesa: <path d="M1 20 9 4h5L6 20Zm8 0 7.5-14L23 20h-5l-1.6-4-2 4Z" />,
  coast: (
    <>
      <circle cx="12" cy="12" r="3.3" />
      <path
        d="M8 5a8 8 0 0 0 0 14M16 5a8 8 0 0 1 0 14"
        stroke="currentColor"
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </>
  ),
  orbit: (
    <>
      <circle cx="12" cy="12" r="6.8" />
      <ellipse
        cx="12"
        cy="12"
        rx="12"
        ry="4.3"
        transform="rotate(-36 12 12)"
        stroke="currentColor"
        strokeWidth="2"
        fill="none"
      />
    </>
  ),
  fields: <path d="M14 1 3 14h7L8 23l13-14h-8Z" />,
  tide: <path d="M1 21 12 2l-1 14Zm13-5V6l8 15-8-2Z" />,
};
export function Emblem({ cover, favicon }: { cover: Cover; favicon?: string }) {
  return (
    <span className={`emblem ${cover}`}>
      {favicon ? (
        <Image width={32} height={32} alt="" src={`data:image/webp;base64,${favicon}`} />
      ) : (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
          {symbols[cover]}
        </svg>
      )}
    </span>
  );
}
export function Scenery({
  cover,
  priority = false,
  screenshot,
}: {
  cover: Cover;
  priority?: boolean;
  screenshot?: string;
}) {
  return (
    <Image
      alt=""
      width={1080}
      height={380}
      loading={priority ? "eager" : "lazy"}
      className="scenery"
      src={screenshot ? `data:image/webp;base64,${screenshot}` : `/covers/${cover}.webp`}
    />
  );
}
