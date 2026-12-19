"use client";

import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";

/* -------------------------------------------------------------------------- */
/* Button                                                                     */
/* -------------------------------------------------------------------------- */

type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "danger"
  | "dangerOutline";
type ButtonSize = "sm" | "md" | "lg";

const BUTTON_BASE =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E37]/30 focus-visible:ring-offset-1 dark:focus-visible:ring-[#40B26E]/40 dark:focus-visible:ring-offset-[#0E110F] disabled:pointer-events-none disabled:opacity-45";

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[13px]",
  md: "h-9 px-3.5 text-sm",
  lg: "h-11 px-5 text-sm",
};

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-[#1B5E37] text-white shadow-sm hover:bg-[#164D2D] dark:bg-[#257A49] dark:hover:bg-[#2E8F57]",
  secondary:
    "border border-[#DFDCD2] bg-white text-[#17181A] shadow-[0_1px_0_rgba(0,0,0,0.03)] hover:bg-[#F4F2EC] dark:border-[#313A34] dark:bg-[#1C221E] dark:text-[#F3F3EE] dark:hover:bg-[#242B27]",
  ghost:
    "text-[#4A4C50] hover:bg-[#EFEDE6] hover:text-[#17181A] dark:text-[#A5ABA6] dark:hover:bg-[#1C221E] dark:hover:text-[#F3F3EE]",
  danger:
    "bg-[#B5491A] text-white shadow-sm hover:bg-[#9C3E15] dark:bg-[#C25120] dark:hover:bg-[#D45B27]",
  dangerOutline:
    "border border-[#E8C8B8] bg-white text-[#B5491A] shadow-[0_1px_0_rgba(0,0,0,0.02)] hover:bg-[#FDF5F1] dark:border-[#5A301E] dark:bg-[#161B18] dark:text-[#F29168] dark:hover:bg-[#281811]",
};

export function buttonClasses(
  variant: ButtonVariant = "secondary",
  size: ButtonSize = "md",
  className = ""
): string {
  return `${BUTTON_BASE} ${BUTTON_SIZES[size]} ${BUTTON_VARIANTS[variant]} ${className}`;
}

export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  type = "button",
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return (
    <button
      type={type}
      className={buttonClasses(variant, size, className)}
      {...props}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Card                                                                       */
/* -------------------------------------------------------------------------- */

export function Card({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`overflow-hidden rounded-lg border border-[#E5E2D9] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-[#272E2A] dark:bg-[#161B18] dark:shadow-none ${className}`}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  description,
  action,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-[#EEECE4] px-5 py-4 dark:border-[#222925]">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-[#17181A] dark:text-[#F3F3EE]">
          {title}
        </h2>
        {description && (
          <p className="mt-0.5 text-[13px] text-[#6B6D70] dark:text-[#A5ABA6]">
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Badge & StatusDot                                                          */
/* -------------------------------------------------------------------------- */

type Tone = "neutral" | "success" | "warning" | "danger" | "dark";

const BADGE_TONES: Record<Tone, string> = {
  neutral:
    "bg-[#F1EFE9] text-[#4A4C50] dark:bg-[#222925] dark:text-[#B9BFB9]",
  success:
    "bg-[#E8F2EC] text-[#1B5E37] dark:bg-[#183324] dark:text-[#6FD898]",
  warning:
    "bg-[#FBF3D6] text-[#7A5B00] dark:bg-[#3A3012] dark:text-[#F3CE5A]",
  danger:
    "bg-[#F9E9E1] text-[#B5491A] dark:bg-[#3B1F14] dark:text-[#F29168]",
  dark:
    "bg-[#17181A] text-white dark:bg-[#E9C53A] dark:text-[#141614]",
};

export function Badge({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ${BADGE_TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

const DOT_TONES: Record<Exclude<Tone, "dark">, string> = {
  neutral: "bg-[#A3A5A8] dark:bg-[#6E7570]",
  success: "bg-[#1B5E37] dark:bg-[#49B977]",
  warning: "bg-[#D9A800] dark:bg-[#E9C53A]",
  danger: "bg-[#B5491A] dark:bg-[#E87A48]",
};

export function StatusDot({
  tone = "neutral",
  pulse = false,
}: {
  tone?: Exclude<Tone, "dark">;
  pulse?: boolean;
}) {
  return (
    <span className="relative inline-flex h-2 w-2 shrink-0">
      {pulse && (
        <span
          className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${DOT_TONES[tone]}`}
        />
      )}
      <span
        className={`relative inline-flex h-2 w-2 rounded-full ${DOT_TONES[tone]}`}
      />
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Notice                                                                     */
/* -------------------------------------------------------------------------- */

const NOTICE_TONES = {
  neutral:
    "border-[#E5E2D9] bg-[#FAF9F5] text-[#4A4C50] dark:border-[#272E2A] dark:bg-[#1C221E] dark:text-[#B9BFB9]",
  success:
    "border-[#CFE3D6] bg-[#F3F8F5] text-[#1B5E37] dark:border-[#234C34] dark:bg-[#13261B] dark:text-[#7CE0A3]",
  danger:
    "border-[#F0D3C5] bg-[#FDF5F1] text-[#B5491A] dark:border-[#5A301E] dark:bg-[#281811] dark:text-[#F29168]",
} as const;

export function Notice({
  tone = "neutral",
  title,
  children,
  className = "",
}: {
  tone?: keyof typeof NOTICE_TONES;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={`rounded-lg border px-4 py-3 text-sm ${NOTICE_TONES[tone]} ${className}`}
    >
      {title && (
        <p className="font-medium text-[#17181A] dark:text-[#F3F3EE]">
          {title}
        </p>
      )}
      {children && <div className={title ? "mt-0.5" : ""}>{children}</div>}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Tabs (underline style)                                                     */
/* -------------------------------------------------------------------------- */

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  className = "",
}: {
  tabs: { id: T; label: string; badge?: ReactNode }[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={`flex gap-6 border-b border-[#E5E2D9] dark:border-[#272E2A] ${className}`}
    >
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`-mb-px inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors ${
              active
                ? "border-[#1B5E37] text-[#17181A] dark:border-[#49B977] dark:text-[#F3F3EE]"
                : "border-transparent text-[#6B6D70] hover:text-[#17181A] dark:text-[#8E9690] dark:hover:text-[#F3F3EE]"
            }`}
          >
            {tab.label}
            {tab.badge}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* ConfirmDialog                                                              */
/* -------------------------------------------------------------------------- */

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "primary",
  requireTypedText,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  requireTypedText?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [typedText, setTypedText] = useState("");
  const confirmRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  const isConfirmDisabled = Boolean(
    requireTypedText && typedText.trim() !== requireTypedText
  );

  useEffect(() => {
    if (!open) {
      setTypedText("");
      return;
    }
    setTypedText("");
    if (requireTypedText) {
      inputRef.current?.focus();
    } else {
      confirmRef.current?.focus();
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancelRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, requireTypedText]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-[#17181A]/45 dark:bg-black/70"
        onClick={onCancel}
        aria-hidden="true"
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        className="relative w-full max-w-md rounded-lg border border-[#E5E2D9] bg-white p-6 shadow-xl dark:border-[#272E2A] dark:bg-[#161B18]"
      >
        <h2
          id="confirm-dialog-title"
          className="text-base font-semibold text-[#17181A] dark:text-[#F3F3EE]"
        >
          {title}
        </h2>
        {description && (
          <div className="mt-2 text-sm leading-relaxed text-[#6B6D70] dark:text-[#A5ABA6]">
            {description}
          </div>
        )}
        {requireTypedText && (
          <div className="mt-4 space-y-1.5">
            <label
              htmlFor="confirm-typed-input"
              className="block text-xs font-medium text-[#4A4C50] dark:text-[#C8CEC9]"
            >
              Type {requireTypedText} To Confirm
            </label>
            <input
              ref={inputRef}
              id="confirm-typed-input"
              type="text"
              autoComplete="off"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder={requireTypedText}
              className="h-9 w-full rounded-md border border-[#DCDAD1] bg-white px-3 font-mono text-sm text-[#17181A] outline-none transition placeholder:text-[#A3A5A8] focus:border-[#B5491A] focus:ring-2 focus:ring-[#B5491A]/20 dark:border-[#313A34] dark:bg-[#121614] dark:text-[#F3F3EE] dark:placeholder:text-[#6E7570] dark:focus:border-[#F29168] dark:focus:ring-[#F29168]/25"
            />
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button
            ref={confirmRef}
            variant={tone}
            disabled={isConfirmDisabled}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
