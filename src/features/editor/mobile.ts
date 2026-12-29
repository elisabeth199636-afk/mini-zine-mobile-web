import { useRef, useLayoutEffect, useEffect, useState } from "react";

import type { PhotoSlotLayer, PhotoTransform } from "../../types/zine";
import { clampPhotoTransform, DEFAULT_PHOTO_TRANSFORM } from "./photoTransformMath";

export const compact = window.matchMedia("(max-width: 960px)");

export function useMobile() {
  const [mobile, setMobile] = useState(compact.matches);
  useEffect(() => {
    const sync = () => setMobile(compact.matches);
    compact.addEventListener("change", sync);
    return () => compact.removeEventListener("change", sync);
  }, []);
  return mobile;
}

interface PhotoTarget {
  slot: PhotoSlotLayer;
  asset: { width: number; height: number };
  cropping: boolean;
  commit: (transform: PhotoTransform) => void;
}

// Freeze the target and coordinate system until both fingers lift.
function startPhotoPinch(host: HTMLElement, target: PhotoTarget | null, zoom: number,
  centerX: number, centerY: number) {
  const stage = host.querySelector(".konvajs-content")?.getBoundingClientRect();
  if (!target || !stage) return null;
  const { left, top } = stage;
  const { slot, asset, cropping } = target;
  const angle = slot.rotation * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  function local(x: number, y: number) {
    const dx = (x - left - MOBILE_STAGE_PAD) / zoom - slot.x - slot.width / 2;
    const dy = (y - top - MOBILE_STAGE_PAD) / zoom - slot.y - slot.height / 2;
    return { x: dx * cos + dy * sin, y: dy * cos - dx * sin };
  }
  const origin = local(centerX, centerY);
  if (!cropping && (Math.abs(origin.x) > slot.width / 2 || Math.abs(origin.y) > slot.height / 2)) return null;

  const clamp = (tf: PhotoTransform) =>
    clampPhotoTransform(tf, asset.width, asset.height, slot.width, slot.height);
  const initial = clamp(slot.photoTransform ?? DEFAULT_PHOTO_TRANSFORM);
  let latest = initial;
  return {
    move(x: number, y: number, ratio: number) {
      const point = local(x, y);
      const scale = clamp({ ...initial, scale: initial.scale * ratio }).scale;
      latest = clamp({
        ...initial, scale,
        offsetX: point.x - (origin.x - initial.offsetX) * scale / initial.scale,
        offsetY: point.y - (origin.y - initial.offsetY) * scale / initial.scale,
      });
      return { ...slot, photoTransform: latest };
    },
    finish() {
      if (latest.scale !== initial.scale || latest.offsetX !== initial.offsetX || latest.offsetY !== initial.offsetY) {
        target.commit(latest);
      }
    },
  };
}

export const MOBILE_STAGE_PAD = 22;

// Capture before Konva starts a second drag. Let touchend through for drag cleanup.
export function usePinch(host: React.RefObject<HTMLDivElement>, mobile: boolean,
  zoom: number, setZoom: (z: number) => void, setFit: (fit: boolean) => void,
  photo: PhotoTarget | null) {
  const [preview, setPreview] = useState<PhotoSlotLayer | null>(null);
  const target = useRef(photo);
  target.current = photo;
  const currentZoom = useRef(zoom); currentZoom.current = zoom;
  const pending = useRef<{dx:number; dy:number} | null>(null);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el || !pending.current) return;
    const {dx,dy} = pending.current;
    el.scrollLeft = (el.scrollWidth-el.clientWidth)/2 + dx;
    el.scrollTop = (el.scrollHeight-el.clientHeight)/2 + dy;
    pending.current = null;
  }, [zoom,host]);
  useEffect(() => {
    const el = host.current;
    if (!mobile || !el) return;
    let photoPinch: ReturnType<typeof startPhotoPinch> = null;
    let pinch: { distance: number; x: number; y: number; scale: number } | null = null;

    function gesture(e: TouchEvent) {
      if (!el || (!pinch && e.touches.length < 2)) return;
      e.preventDefault();
      e.stopPropagation();
      const [a,b] = Array.from(e.touches);
      if (!a || !b) return;
      const rect = el.getBoundingClientRect();
      const x = (a.clientX + b.clientX)/2 - rect.left - rect.width/2;
      const y = (a.clientY + b.clientY)/2 - rect.top - rect.height/2;
      const distance = Math.max(1, Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY));
      const centerX = (a.clientX + b.clientX) / 2;
      const centerY = (a.clientY + b.clientY) / 2;
      if (!pinch) {
        photoPinch = startPhotoPinch(el, target.current, currentZoom.current, centerX, centerY);
        pinch = { distance, scale: currentZoom.current, x: x + el.scrollLeft - (el.scrollWidth-el.clientWidth)/2,
          y: y + el.scrollTop - (el.scrollHeight-el.clientHeight)/2 };
        return;
      }
      if (photoPinch) {
        setPreview(photoPinch.move(centerX, centerY, distance / pinch.distance));
        return;
      }
      // Cap the backing store across Konva layers on high-DPR phones.
      const maxZoom = Math.min(1.5, 4 / window.devicePixelRatio);
      const next = Math.min(maxZoom, Math.max(0.08, pinch.scale * distance/pinch.distance));
      const dx = pinch.x * next/pinch.scale - x;
      const dy = pinch.y * next/pinch.scale - y;
      if (next === currentZoom.current) {
        el.scrollLeft = (el.scrollWidth-el.clientWidth)/2 + dx;
        el.scrollTop = (el.scrollHeight-el.clientHeight)/2 + dy;
      } else {
        pending.current = {dx,dy};
        setFit(false);
        setZoom(next);
      }
    }
    function end(e: TouchEvent) {
      if (pinch && (!e.touches.length || e.type === "touchcancel")) {
        if (e.type !== "touchcancel") photoPinch?.finish();
        photoPinch = null;
        setPreview(null);
        // Ignore taps synthesized by Konva at the end of a pinch.
        setTimeout(() => { delete el!.dataset.pinching; }, 0);
        pinch = null;
      }
    }
    function start(e: TouchEvent) {
      if (e.touches.length >= 2) el!.dataset.pinching = "true";
      gesture(e);
    }
    el.addEventListener("touchstart", start, { capture:true, passive:false });
    el.addEventListener("touchmove", gesture, { capture:true, passive:false });
    el.addEventListener("touchend", end, true);
    el.addEventListener("touchcancel", end, true);
    return () => {
      delete el.dataset.pinching;
      el.removeEventListener("touchstart", start, true);
      el.removeEventListener("touchmove", gesture, true);
      el.removeEventListener("touchend", end, true);
      el.removeEventListener("touchcancel", end, true);
    };
  }, [mobile, host, setZoom, setFit]);
  return mobile && preview?.id === photo?.slot.id ? preview : null;
}
