"use client";

import { Fragment, useEffect, useState } from "react";

// Microsoft Fluent 3D emojis (MIT), served by jsDelivr
const CDN = "https://cdn.jsdelivr.net/npm/@lobehub/fluent-emoji-3d@1.1.0/assets/";
const code = (e: string) => [...e].map((c) => c.codePointAt(0)!.toString(16)).join("-");
export const emojiUrl = (e: string) => `${CDN}${code(e)}.webp`;

/** One emoji as a 3D picture. Without the network, or when there is no picture of it, the sign itself is shown. */
export function Emoji({ e, size = 18, className = "" }: { e: string; size?: number; className?: string }) {
  const [miss, setMiss] = useState(0);
  useEffect(() => setMiss(0), [e]);
  if (miss > 1) return <span aria-hidden="true" className={className} style={{ fontSize: size * 0.85, lineHeight: 1 }}>{e}</span>;
  return (
    <img
      // some old signs have a picture only under their "as emoji" name (…-fe0f)
      src={miss ? emojiUrl(`${e}\uFE0F`) : emojiUrl(e)}
      alt=""
      width={size}
      height={size}
      draggable={false}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setMiss((n) => n + 1)}
      className={`inline-block shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

const ANY = /(\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*)/u;

/** A text whose emojis are 3D pictures. */
export function EmojiText({ text, size = 18 }: { text: string; size?: number }) {
  const parts = text.split(ANY);
  if (parts.length === 1) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) => (i % 2 && !/^[©®™]/.test(p) ? <Emoji key={i} e={p} size={size} className="mx-px align-[-0.2em]" /> : <Fragment key={i}>{p}</Fragment>))}
    </>
  );
}
