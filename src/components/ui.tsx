"use client";

import {
  useEffect,
  useRef,
  type ComponentProps,
  type ReactNode,
} from "react";

/* -------------------------------------------------------------------------- */
/* Button                                                                     */
/* -------------------------------------------------------------------------- */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "dangerOutline";
type ButtonSize = "sm" | "md" | "lg";

const BUTTON_BASE =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E37]/30 focus-visible:ring-offset-1 dark:focus-visible:ring-[#40B26E]/40 dark:focus-visible:ring-offset-[#111312] disabled:pointer-events-none disabled:opacity-45";

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[13px]",
  md: "h-9 px-3.5 text-sm",
  lg: "h-11 px-5 text-sm",
};

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-[#1B5E37] text-white shadow-sm hover:bg-[#164D2D] dark:bg-[#257A49] dark:hover:bg-[#2E8F57]",
  secondary:
    "border border-[#E2E0D9] bg-white text-[#17181A] shadow-[0_1px_0_rgba(0,0,0,0.03)] hover:bg-[#F4F3EF] dark:border-[#2E3430] dark:bg-[#1F2421] dark:text-[#F2F2EE] dark:hover:bg-[#282E2A]",
  ghost:
    "text-[#4A4C50] hover:bg-[#EFEEE9] hover:text-[#17181A] dark:text-[#A3A8A4] dark:hover:bg-[#232825] dark:hover:text-[#F2F2EE]",
  danger:
    "bg-[#B5491A] text-white shadow-sm hover:bg-[#9C3E15] dark:bg-[#C25120] dark:hover:bg-[#D45B27]",
  dangerOutline:
    "border border-[#E8C8B8] bg-white text-[#B5491A] shadow-[0_1px_0_rgba(0,0,0,0.02)] hover:bg-[#FDF5F1] dark:border-[#532B1A] dark:bg-[#191C1A] dark:text-[#F08C62] dark:hover:bg-[#291710]",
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
      className={`overflow-hidden rounded-lg border border-[#E6E4DE] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-[#2A2F2C] dark:bg-[#191C1A] dark:shadow-none ${className}`}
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
    <div className="flex items-start justify-between gap-4 border-b border-[#EEECE6] px-5 py-4 dark:border-[#262B28]">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-[#17181A] dark:text-[#F2F2EE]">
          {title}
        </h2>
        {description && (
          <p className="mt-0.5 text-[13px] text-[#6B6D70] dark:text-[#9CA19D]">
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
    "bg-[#F1F0EC] text-[#4A4C50] dark:bg-[#262B28] dark:text-[#B5BAB6]",
  success:
    "bg-[#E8F2EC] text-[#1B5E37] dark:bg-[#193525] dark:text-[#6FD898]",
  warning:
    "bg-[#FBF3D6] text-[#7A5B00] dark:bg-[#3A3012] dark:text-[#F3CE5A]",
  danger:
    "bg-[#F9E9E1] text-[#B5491A] dark:bg-[#3B1F14] dark:text-[#F08C62]",
  dark:
    "bg-[#17181A] text-white dark:bg-[#E9C53A] dark:text-[#17181A]",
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
  neutral: "bg-[#A3A5A8]",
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
    "border-[#E6E4DE] bg-[#FAFAF8] text-[#4A4C50] dark:border-[#2A2F2C] dark:bg-[#1E2220] dark:text-[#B5BAB6]",
  success:
    "border-[#CFE3D6] bg-[#F3F8F5] text-[#1B5E37] dark:border-[#234C34] dark:bg-[#14271C] dark:text-[#7CE0A3]",
  danger:
    "border-[#F0D3C5] bg-[#FDF5F1] text-[#B5491A] dark:border-[#532B1A] dark:bg-[#291710] dark:text-[#F09770]",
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
        <p className="font-medium text-[#17181A] dark:text-[#F2F2EE]">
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
      className={`flex gap-6 border-b border-[#E6E4DE] dark:border-[#2A2F2C] ${className}`}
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
                ? "border-[#1B5E37] text-[#17181A] dark:border-[#49B977] dark:text-[#F2F2EE]"
                : "border-transparent text-[#6B6D70] hover:text-[#17181A] dark:text-[#8E938F] dark:hover:text-[#F2F2EE]"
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
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!open) return;
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancelRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-[#17181A]/45 dark:bg-black/65"
        onClick={onCancel}
        aria-hidden="true"
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        className="relative w-full max-w-md rounded-lg border border-[#E6E4DE] bg-white p-6 shadow-xl dark:border-[#2A2F2C] dark:bg-[#191C1A]"
      >
        <h2
          id="confirm-dialog-title"
          className="text-base font-semibold text-[#17181A] dark:text-[#F2F2EE]"
        >
          {title}
        </h2>
        {description && (
          <div className="mt-2 text-sm leading-relaxed text-[#6B6D70] dark:text-[#9CA19D]">
            {description}
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button ref={confirmRef} variant={tone} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
