"use client";

import { motion, useReducedMotion } from "framer-motion";
import { BOUNCY } from "@/components/motion";

export function LogoMark({ size = 36 }: { size?: number; delay?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden="true">
      <defs>
        <linearGradient id="jarwis-core" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#8A68EE" />
          <stop offset="55%" stopColor="#4F8FEA" />
          <stop offset="100%" stopColor="#CDEFD9" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="36" height="36" rx="11" fill="#23212B" />
      <circle cx="18" cy="18" r="11" fill="none" stroke="url(#jarwis-core)" strokeWidth="2.2" strokeDasharray="18 5 8 5" />
      <circle cx="18" cy="18" r="6.5" fill="none" stroke="#FFD6C2" strokeWidth="1.6" strokeOpacity="0.9" />
      <path d="M18 11.5L19.8 16.2L24.5 18L19.8 19.8L18 24.5L16.2 19.8L11.5 18L16.2 16.2Z" fill="#FFF1B8" />
    </svg>
  );
}

/** Sticky-note mascot — bobs gently, blinks, and its shadow squashes with each bob. */
export function Mascot({ size = 74 }: { size?: number }) {
  return (
    <div className="relative shrink-0" style={{ width: size, height: size * 1.08 }} aria-hidden="true">
      <div className="absolute inset-x-0 top-0 animate-bob">
        <svg viewBox="0 0 80 80" width={size} height={size}>
          <path
            d="M16 9h38l15 15v39a9 9 0 0 1-9 9H16a9 9 0 0 1-9-9V18a9 9 0 0 1 9-9Z"
            fill="#FFF1B8"
            stroke="#23212B"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <path d="M54 9v9a6 6 0 0 0 6 6h9" fill="#FFE27F" stroke="#23212B" strokeWidth="2.6" strokeLinejoin="round" />
          {/* checklist lines */}
          <path d="M17 24h18" stroke="#23212B" strokeOpacity=".22" strokeWidth="2.6" strokeLinecap="round" />
          {/* eyes */}
          <g className="svg-center animate-blink">
            <ellipse cx="30" cy="43" rx="3.4" ry="4.4" fill="#23212B" />
            <ellipse cx="49" cy="43" rx="3.4" ry="4.4" fill="#23212B" />
            <circle cx="31.2" cy="41.4" r="1.2" fill="#fff" />
            <circle cx="50.2" cy="41.4" r="1.2" fill="#fff" />
          </g>
          <circle cx="23" cy="52" r="4.2" fill="#FFB49A" opacity=".85" />
          <circle cx="56" cy="52" r="4.2" fill="#FFB49A" opacity=".85" />
          <path d="M34.5 52.5q5 5.5 10 0" fill="none" stroke="#23212B" strokeWidth="2.6" strokeLinecap="round" />
          {/* check badge */}
          <circle cx="12" cy="13" r="8.5" fill="#CDEFD9" stroke="#23212B" strokeWidth="2.4" />
          <path d="m8.4 13.2 2.6 2.6 4.8-5" fill="none" stroke="#23212B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <span className="absolute bottom-0 left-1/2 h-2 -translate-x-1/2 animate-shadow-squash rounded-[50%] bg-ink/15" style={{ width: size * 0.62 }} />
    </div>
  );
}

/** Three bouncing dots — someone is typing. */
export function TypingDots({ color = "#23212B", size = 5 }: { color?: string; size?: number }) {
  return (
    <span className="inline-flex items-end gap-[3px]" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="block animate-typing rounded-full"
          style={{ width: size, height: size, background: color, animationDelay: `${i * 0.15}s`, ["--amp" as string]: `${-size * 0.9}px` }}
        />
      ))}
    </span>
  );
}

/** Soft expanding ring behind a dot (unread, live, today…). */
export function PingDot({ className = "", color = "bg-peach-deep", size = 8, delay = 0, ring = "ring-white" }: { className?: string; color?: string; size?: number; delay?: number; ring?: string }) {
  return (
    <span className={`flex ${/\b(absolute|fixed)\b/.test(className) ? "" : "relative"} ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <span className={`absolute inset-0 animate-ping-soft rounded-full ${color}`} style={{ animationDelay: `${delay}s` }} />
      <span className={`relative rounded-full ring-2 ${ring} ${color}`} style={{ width: size, height: size }} />
    </span>
  );
}
