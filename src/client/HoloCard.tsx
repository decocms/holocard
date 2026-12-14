import { type CSSProperties, useEffect, useId, useLayoutEffect, useRef } from "react";
import {
  askedRows,
  azulejoStrips,
  azulejoVars,
  photoRows,
  showsOccasion,
} from "@/core/azulejo";
import type { CardManifest } from "@/core/types";

interface HoloCardProps {
  manifest: CardManifest;
  photoUrl: string;
  /** While set, tapping the card opens this file input instead of flipping it. */
  photoInputId?: string;
  editable?: boolean;
  onFieldChange?: (
    field: "occasion" | "title" | "message" | "signature",
    value: string,
  ) => void;
  onPhotoPositionChange?: (x: number, y: number) => void;
  className?: string;
  /** No seal, and the paid finishes show. */
  paid?: boolean;
}

/** The front of an azulejo card, as renderAzulejo() writes it in the published page. */
function AzulejoFront({
  manifest,
  photo,
  paid = false,
  children,
}: {
  manifest: CardManifest;
  photo: React.ReactNode;
  paid?: boolean;
  children: React.ReactNode;
}) {
  const { left, right } = azulejoStrips(manifest, !paid);
  return (
    <span className="azu">
      <span className="azu-left azu-foil" aria-hidden="true" dangerouslySetInnerHTML={{ __html: left }} />
      {photo}
      <span className="azu-right azu-foil" aria-hidden="true" dangerouslySetInnerHTML={{ __html: right }} />
      {children}
    </span>
  );
}

const azulejoStyle = (manifest: CardManifest) =>
  ({
    ...azulejoVars(manifest),
    "--rows": photoRows(manifest),
    "--photo-x": `${manifest.photoPositionX}%`,
    "--photo-y": `${manifest.photoPositionY}%`,
  }) as CSSProperties;

/** A still card without the message, to choose a theme by how it looks. */
export function MiniCard({ manifest, photoUrl }: { manifest: CardManifest; photoUrl: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the fit reads the title from the page.
  useLayoutEffect(() => (ref.current ? window.azulejo?.mount(ref.current) : undefined), [manifest.title]);
  return (
    <span className="holo-stage holo-stage--azulejo mini" aria-hidden="true">
      <span ref={ref} className="holo-card" data-template="azulejo" data-rows="auto" style={azulejoStyle(manifest)}>
        <AzulejoFront
          manifest={manifest}
          photo={
            <span className="azu-photo">
              <img className="holo-photo" src={photoUrl} alt="" />
            </span>
          }
        >
          <span className="azu-copy">
            <span className="azu-title">{manifest.title}</span>
          </span>
        </AzulejoFront>
      </span>
    </span>
  );
}

type OrientationConstructor = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<"granted" | "denied">;
};

export function HoloCard({
  manifest,
  photoUrl,
  photoInputId,
  editable = false,
  onFieldChange,
  onPhotoPositionChange,
  className = "",
  paid = false,
}: HoloCardProps) {
  const finishes = paid ? (manifest.finishes ?? []) : [];
  const azulejo = manifest.template === "azulejo";
  const inputId = useId();
  const cardRef = useRef<HTMLLabelElement>(null);
  const photoDragRef = useRef({
    dragging: false,
    startX: 0,
    startY: 0,
    originX: 50,
    originY: 50,
  });
  const copyRef = useRef<HTMLSpanElement>(null);
  const stateRef = useRef({
    rx: 0,
    ry: 0,
    tx: 0,
    ty: 0,
    active: false,
    raf: 0,
    dragging: false,
    moved: false,
    startX: 0,
    startY: 0,
    baseBeta: null as number | null,
    baseGamma: null as number | null,
    orientationEnabled: false,
    orientationReceiving: false,
    orientationGranted: false,
    permissionBusy: false,
  });

  // Orientation listeners intentionally mount once and keep mutable motion in refs.
  // biome-ignore lint/correctness/useExhaustiveDependencies: remounting would duplicate sensor listeners.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const Orientation = window.DeviceOrientationEvent as OrientationConstructor | undefined;
    if (Orientation && typeof Orientation.requestPermission !== "function") enableOrientation();
    return () => {
      window.removeEventListener("deviceorientation", onOrientation);
      cancelAnimationFrame(stateRef.current.raf);
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: ref-based fitting must rerun when manifest content changes.
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (card && azulejo) return window.azulejo?.mount(card);
    const copy = copyRef.current;
    if (!card || !copy) return;
    let frame = requestAnimationFrame(fitCopy);
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fitCopy);
    });
    observer.observe(card);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [
    azulejo,
    photoUrl,
    editable,
    manifest.accent,
    manifest.photoHeight,
    manifest.occasion,
    manifest.title,
    manifest.message,
    manifest.signature,
  ]);

  function applyCopyScale(scale: number) {
    const card = cardRef.current;
    if (!card) return;
    card.style.setProperty("--title-size", `${(3 * scale).toFixed(2)}rem`);
    card.style.setProperty("--message-size", `${(1.13 * scale).toFixed(2)}rem`);
    card.style.setProperty("--occasion-size", `${(0.86 * scale).toFixed(2)}rem`);
    card.style.setProperty("--signature-size", `${scale.toFixed(2)}rem`);
  }

  function fitCopy() {
    if (azulejo && cardRef.current) return window.azulejo?.fit(cardRef.current);
    const copy = copyRef.current;
    if (!copy) return;
    let scale = 1;
    applyCopyScale(scale);
    void copy.offsetHeight;
    while (copy.scrollHeight > copy.clientHeight + 1 && scale > 0.55) {
      scale = Math.max(0.55, scale - 0.03);
      applyCopyScale(scale);
      void copy.offsetHeight;
    }
  }

  function ensureLoop() {
    if (!stateRef.current.raf) stateRef.current.raf = requestAnimationFrame(tick);
  }

  function tick() {
    const card = cardRef.current;
    const state = stateRef.current;
    if (!card) return;
    state.rx += (state.tx - state.rx) * 0.12;
    state.ry += (state.ty - state.ry) * 0.12;
    card.style.setProperty("--rx", `${state.rx.toFixed(3)}deg`);
    card.style.setProperty("--ry", `${state.ry.toFixed(3)}deg`);
    applyLight(state.rx, state.ry);
    const unsettled = Math.abs(state.tx - state.rx) > 0.02 || Math.abs(state.ty - state.ry) > 0.02;
    if (unsettled) state.raf = requestAnimationFrame(tick);
    else state.raf = 0;
  }

  function applyLight(rx: number, ry: number) {
    const card = cardRef.current;
    if (!card) return;
    const x = Math.max(0, Math.min(100, 50 + (ry / 14) * 48));
    const y = Math.max(0, Math.min(100, 50 - (rx / 14) * 48));
    const strength = Math.min(1, (Math.abs(rx) + Math.abs(ry)) / 18);
    card.style.setProperty("--mx", `${x.toFixed(1)}%`);
    card.style.setProperty("--my", `${y.toFixed(1)}%`);
    card.style.setProperty("--posx", `${(20 + x * 0.6).toFixed(1)}%`);
    card.style.setProperty("--posy", `${(20 + y * 0.6).toFixed(1)}%`);
    card.style.setProperty("--active", Math.max(strength, stateRef.current.active ? 0.35 : 0).toFixed(2));
  }

  function setTarget(rx: number, ry: number, active = true) {
    const state = stateRef.current;
    state.tx = Math.max(-14, Math.min(14, rx));
    state.ty = Math.max(-14, Math.min(14, ry));
    state.active = active;
    ensureLoop();
  }

  function onPointerDown(event: React.PointerEvent<HTMLLabelElement>) {
    const state = stateRef.current;
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      window.matchMedia("(hover: hover) and (pointer: fine)").matches ||
      state.orientationReceiving
    ) {
      return;
    }
    state.dragging = true;
    state.moved = false;
    state.startX = event.clientX;
    state.startY = event.clientY;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const card = cardRef.current;
    if (!card) return;
    const box = card.getBoundingClientRect();
    const state = stateRef.current;
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches && event.buttons === 0) {
      const x = (event.clientX - box.left) / box.width;
      const y = (event.clientY - box.top) / box.height;
      setTarget((0.5 - y) * 28, (x - 0.5) * 28);
      return;
    }
    if (state.dragging && !state.orientationReceiving) {
      const dx = event.clientX - state.startX;
      const dy = event.clientY - state.startY;
      if (Math.hypot(dx, dy) > 7) state.moved = true;
      setTarget((-dy / box.height) * 28, (dx / box.width) * 28);
    }
  }

  function onPointerLeave() {
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) setTarget(0, 0, false);
  }

  function onPointerEnd() {
    const state = stateRef.current;
    if (!state.dragging) return;
    state.dragging = false;
    setTarget(0, 0, false);
  }

  function onOrientation(event: DeviceOrientationEvent) {
    if (event.beta == null || event.gamma == null) return;
    const state = stateRef.current;
    if (state.baseBeta == null) {
      state.baseBeta = event.beta;
      state.baseGamma = event.gamma;
    }
    state.orientationReceiving = true;
    setTarget(
      -(event.beta - state.baseBeta) * 0.45,
      (event.gamma - (state.baseGamma ?? event.gamma)) * 0.45,
    );
  }

  function enableOrientation() {
    const state = stateRef.current;
    if (
      state.orientationEnabled ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    state.orientationEnabled = true;
    state.orientationGranted = true;
    window.addEventListener("deviceorientation", onOrientation);
  }

  async function requestOrientation() {
    const state = stateRef.current;
    if (
      state.orientationGranted ||
      state.permissionBusy ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const Orientation = window.DeviceOrientationEvent as OrientationConstructor | undefined;
    const Motion = window.DeviceMotionEvent as unknown as OrientationConstructor | undefined;
    if (!Orientation) return;
    state.permissionBusy = true;
    try {
      if (typeof Orientation.requestPermission === "function") {
        const permission = await Orientation.requestPermission();
        if (typeof Motion?.requestPermission === "function") {
          try {
            await Motion.requestPermission();
          } catch {
            // Orientation permission is enough for tilt.
          }
        }
        if (permission === "granted") enableOrientation();
      } else {
        enableOrientation();
      }
    } catch {
      // Touch drag remains available when permission is declined.
    } finally {
      state.permissionBusy = false;
    }
  }

  function onCardClick(event: React.MouseEvent<HTMLLabelElement>) {
    if (editable) return;
    if (stateRef.current.moved) {
      event.preventDefault();
      stateRef.current.moved = false;
      return;
    }
    if (!photoInputId) void requestOrientation();
  }

  function editableProps(
    field: "occasion" | "title" | "message" | "signature",
    label: string,
    multiline = false,
  ) {
    if (!editable) return {};
    return {
      contentEditable: true,
      suppressContentEditableWarning: true,
      role: "textbox",
      "aria-label": label,
      "aria-multiline": multiline,
      spellCheck: true,
      "data-placeholder": label,
      onPointerDown: (event: React.PointerEvent<HTMLElement>) => event.stopPropagation(),
      onClick: (event: React.MouseEvent<HTMLElement>) => event.stopPropagation(),
      onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
        if (!multiline && event.key === "Enter") event.preventDefault();
      },
      onInput: (event: React.FormEvent<HTMLElement>) => {
        onFieldChange?.(field, event.currentTarget.innerText ?? "");
        requestAnimationFrame(fitCopy);
      },
      // The fitted title is cut in lines, one element each. It is written as plain text.
      ...(azulejo &&
        field === "title" && {
          onFocus: (event: React.FocusEvent<HTMLElement>) => {
            const title = event.currentTarget;
            title.textContent = (title.textContent ?? "").replace(/\s+/g, " ").trim();
            getSelection()?.selectAllChildren(title);
            getSelection()?.collapseToEnd();
            fitCopy();
          },
          onBlur: fitCopy,
        }),
    };
  }

  function onPhotoPointerDown(event: React.PointerEvent<HTMLSpanElement>) {
    if (!editable || !onPhotoPositionChange) return;
    event.preventDefault();
    event.stopPropagation();
    photoDragRef.current = {
      dragging: true,
      startX: event.clientX,
      startY: event.clientY,
      originX: manifest.photoPositionX,
      originY: manifest.photoPositionY,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function onPhotoPointerMove(event: React.PointerEvent<HTMLSpanElement>) {
    const drag = photoDragRef.current;
    if (!drag.dragging || !onPhotoPositionChange) return;
    event.preventDefault();
    event.stopPropagation();
    const box = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, drag.originX - ((event.clientX - drag.startX) / box.width) * 100));
    const y = Math.max(0, Math.min(100, drag.originY - ((event.clientY - drag.startY) / box.height) * 100));
    onPhotoPositionChange(Math.round(x), Math.round(y));
  }

  function onPhotoPointerEnd(event: React.PointerEvent<HTMLSpanElement>) {
    if (!photoDragRef.current.dragging) return;
    event.preventDefault();
    event.stopPropagation();
    photoDragRef.current.dragging = false;
  }

  const photoHandlers = {
    onPointerDown: onPhotoPointerDown,
    onPointerMove: onPhotoPointerMove,
    onPointerUp: onPhotoPointerEnd,
    onPointerCancel: onPhotoPointerEnd,
  };

  const azulejoFaces = () => (
    <>
      <span className={`holo-face holo-face--front${finishes.includes("frame") ? " azu-foil" : ""}`}>
        <AzulejoFront
          manifest={manifest}
          paid={paid}
          photo={
            <span className={`azu-photo${editable ? " is-photo-editable" : ""}`} {...photoHandlers}>
              {/* A new photo is a new element: until it arrives, the tile shows and not the last photo. */}
              <img key={photoUrl} className="holo-photo" src={photoUrl} alt="" />
            </span>
          }
        >
          {finishes.includes("snow") ? <span className="holo-snow" aria-hidden="true" /> : null}
          <span className="azu-copy">
            {showsOccasion(manifest) ? (
              <span className="azu-occasion" {...editableProps("occasion", "Ocasião")}>
                {manifest.occasion}
              </span>
            ) : null}
            <span className="azu-title" {...editableProps("title", "Título")}>
              {manifest.title}
            </span>
            <span className="azu-message" {...editableProps("message", "Mensagem", true)}>
              {manifest.message}
            </span>
            {manifest.signature || editable ? (
              <span className="azu-signature" {...editableProps("signature", "Assinatura")}>
                {manifest.signature}
              </span>
            ) : null}
          </span>
          <span className="azu-glare" aria-hidden="true" />
          {paid ? null : (
            <span className="holo-chip" aria-hidden="true">
              holocard
            </span>
          )}
        </AzulejoFront>
      </span>
      <span className="holo-face holo-face--back">
        <span className="azu azu-foil">
          <span className="azu-cover" />
          <span className={`azu-back-mark${paid ? " is-paid" : ""}`}>{paid ? "✦" : "holocard ✦"}</span>
        </span>
      </span>
    </>
  );

  return (
    <div
      className={`holo-stage ${azulejo ? "holo-stage--azulejo " : ""}${className}`}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
    >
      <input className="holo-flip-toggle" id={inputId} type="checkbox" aria-label="Virar o cartão" />
      <label
        ref={cardRef}
        className="holo-card"
        htmlFor={editable ? undefined : (photoInputId ?? inputId)}
        data-template={manifest.template}
        data-accent={manifest.accent}
        data-frame={manifest.frame}
        data-pattern={manifest.pattern}
        data-finishes={finishes.join(" ") || undefined}
        data-rows={azulejo ? askedRows(manifest) : undefined}
        style={
          {
            ...(azulejo && azulejoStyle(manifest)),
            "--photo-height": `${manifest.photoHeight}%`,
            "--photo-x": `${manifest.photoPositionX}%`,
            "--photo-y": `${manifest.photoPositionY}%`,
            "--custom-color": manifest.customColor,
          } as CSSProperties
        }
        onPointerDown={onPointerDown}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClick={onCardClick}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") void requestOrientation();
        }}
      >
        <span className="holo-flipper">
          {azulejo ? azulejoFaces() : (<>
          <span className="holo-face holo-face--front">
            <span className="holo-surface">
              <span
                className={`holo-photo-wrap${editable ? " is-photo-editable" : ""}`}
                {...photoHandlers}
              >
                <img className="holo-photo" src={photoUrl} alt="" />
                <span className="holo-photo-foil" aria-hidden="true" />
                <span className="holo-sparkle" aria-hidden="true" />
              </span>
              <span className="holo-copy" ref={copyRef}>
                <span className="holo-occasion" {...editableProps("occasion", "Ocasião")}>
                  {manifest.occasion}
                </span>
                <span className="holo-title" {...editableProps("title", "Título")}>
                  {manifest.title}
                </span>
                <span className="holo-message" {...editableProps("message", "Mensagem", true)}>
                  {manifest.message}
                </span>
                {manifest.signature || editable ? (
                  <span className="holo-signature" {...editableProps("signature", "Assinatura")}>
                    {manifest.signature}
                  </span>
                ) : null}
              </span>
              {finishes.includes("snow") ? <span className="holo-snow" aria-hidden="true" /> : null}
              <span className="holo-foil" aria-hidden="true" />
              <span className="holo-lines" aria-hidden="true" />
              <span className="holo-glare" aria-hidden="true" />
            </span>
          </span>
          <span className="holo-face holo-face--back">
            <span className="holo-back">
              <span className="holo-back-foil" aria-hidden="true" />
              <span className="holo-back-glare" aria-hidden="true" />
              <span className="holo-back-logo">
                {paid ? null : "holocard "}
                <span>✦</span>
              </span>
            </span>
          </span>
          </>)}
        </span>
      </label>
      {paid || azulejo ? null : (
        <span className="holo-chip" aria-hidden="true">
          holocard ✦
        </span>
      )}
    </div>
  );
}
