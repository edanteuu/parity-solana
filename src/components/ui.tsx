"use client";

import { useState } from "react";
import { shortAddr } from "@/lib/format";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn ghost"
      style={{ padding: "6px 12px", fontSize: 13 }}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        } catch {
          setDone(false);
        }
      }}
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}

export function MintChip({ mint, label }: { mint: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="chip" title={mint}>
      {label ? <span>{label}</span> : null}
      <span>{shortAddr(mint, 5, 5)}</span>
      <button
        type="button"
        aria-label={`Copy mint ${mint}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(mint);
            setDone(true);
            setTimeout(() => setDone(false), 1600);
          } catch {
            /* clipboard unavailable */
          }
        }}
      >
        {done ? "copied" : "copy"}
      </button>
      <a href={`https://solscan.io/token/${mint}`} target="_blank" rel="noreferrer">
        Solscan
      </a>
    </span>
  );
}

export function ShareVerdict({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  const tweetUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
  return (
    <span style={{ display: "inline-flex", gap: 8, flexWrap: "wrap" }}>
      <button
        type="button"
        className="btn"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setDone(true);
            setTimeout(() => setDone(false), 1800);
          } catch {
            /* clipboard unavailable */
          }
        }}
      >
        {done ? "Verdict copied ✓" : "Copy verdict"}
      </button>
      <a className="btn ghost" href={tweetUrl} target="_blank" rel="noreferrer">
        Share on X
      </a>
    </span>
  );
}
