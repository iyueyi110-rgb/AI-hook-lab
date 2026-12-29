"use client";

import { useEffect, useRef, useState } from "react";

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    try { return document.execCommand("copy"); }
    finally { textarea.remove(); }
  }
}

export function useCopyFeedback() {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = async (text: string, key: string, onCopied?: () => void) => {
    let success = false;
    try { success = await copyText(text); } catch { /* clipboard unavailable */ }
    setCopiedKey(success ? key : null);
    setFailedKey(success ? null : key);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { setCopiedKey(null); setFailedKey(null); }, 1600);
    if (success) onCopied?.();
  };
  return { copiedKey, failedKey, copy };
}
