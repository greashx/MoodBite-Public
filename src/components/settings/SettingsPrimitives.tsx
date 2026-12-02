import React from "react";
import { ChevronRight, Plus, X } from "lucide-react";
import { getSwitchThumbClasses, getSwitchTrackClasses } from "./switchStyles";

interface SettingsSectionProps {
  title: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  description?: string;
  children: React.ReactNode;
  testId?: string;
  className?: string;
}

export function SettingsSection({
  title,
  icon,
  badge,
  description,
  children,
  testId,
  className = "",
}: SettingsSectionProps) {
  return (
    <section className={`space-y-2.5 ${className}`} data-testid={testId}>
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="min-w-0 flex items-center gap-2">
          {icon && <span className="text-primary/85 shrink-0">{icon}</span>}
          <h3 className="font-display text-[17px] font-semibold tracking-tight text-foreground truncate">
            {title}
          </h3>
        </div>
        {badge && <div className="shrink-0">{badge}</div>}
      </div>
      {description && (
        <p className="px-1 text-xs text-muted-foreground leading-relaxed">{description}</p>
      )}
      <div className="editorial-card rounded-2xl overflow-hidden divide-y divide-border/60">
        {children}
      </div>
    </section>
  );
}

interface SettingsRowProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  control: React.ReactNode;
  children?: React.ReactNode;
}

export function SettingsRow({ icon, title, description, control, children }: SettingsRowProps) {
  return (
    <div className="px-4 py-3.5 space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          {icon && (
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted/70 text-foreground/75 border border-border/40">
              {icon}
            </span>
          )}
          <div className="min-w-0 space-y-0.5">
            <h4 className="text-sm font-medium text-foreground leading-snug">{title}</h4>
            {description && (
              <p className="text-xs text-muted-foreground leading-relaxed">{description}</p>
            )}
          </div>
        </div>
        <div className="shrink-0">{control}</div>
      </div>
      {children}
    </div>
  );
}

interface SettingsSwitchProps {
  checked: boolean;
  onToggle: () => void;
  ariaLabel?: string;
}

export function SettingsSwitch({ checked, onToggle, ariaLabel }: SettingsSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={onToggle}
      className={getSwitchTrackClasses(checked)}
    >
      <span aria-hidden="true" className={getSwitchThumbClasses(checked)} />
    </button>
  );
}

interface SettingsActionRowProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  trailing?: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: "default" | "destructive";
}

export function SettingsActionRow({
  icon,
  title,
  description,
  trailing,
  onClick,
  disabled = false,
  tone = "default",
}: SettingsActionRowProps) {
  const isDestructive = tone === "destructive";
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        isDestructive
          ? "hover:bg-destructive/6 active:bg-destructive/10"
          : "hover:bg-muted/45 active:bg-muted/70"
      }`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {icon && (
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
              isDestructive
                ? "bg-destructive/10 border-destructive/20 text-destructive"
                : "bg-muted/70 border-border/40 text-foreground/75"
            }`}
          >
            {icon}
          </span>
        )}
        <div className="min-w-0 space-y-0.5">
          <span
            className={`block text-sm font-medium leading-snug ${
              isDestructive ? "text-destructive" : "text-foreground"
            }`}
          >
            {title}
          </span>
          {description && (
            <span className="block text-xs text-muted-foreground leading-relaxed">
              {description}
            </span>
          )}
        </div>
      </div>
      <div className="shrink-0 flex items-center gap-2">
        {trailing ?? <ChevronRight size={16} className="text-muted-foreground/70" />}
      </div>
    </button>
  );
}

interface SettingsChipInputProps {
  items: string[];
  renderLabel: (item: string) => string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  onAdd: (e: React.FormEvent) => void;
  onRemove: (item: string) => void;
  addAriaLabel: string;
  removeAriaLabelPrefix: string;
  chipTone?: "neutral" | "amber" | "destructive";
  chipIcon?: React.ReactNode;
}

export function SettingsChipInput({
  items,
  renderLabel,
  placeholder,
  value,
  onChange,
  onAdd,
  onRemove,
  addAriaLabel,
  removeAriaLabelPrefix,
  chipTone = "neutral",
  chipIcon,
}: SettingsChipInputProps) {
  const chipToneClass =
    chipTone === "destructive"
      ? "bg-destructive/10 border-destructive/25 text-destructive"
      : chipTone === "amber"
        ? "bg-amber-500/10 border-amber-500/25 text-amber-800 dark:text-amber-300"
        : "bg-secondary/90 border-border/60 text-secondary-foreground";

  const removeHoverClass =
    chipTone === "destructive"
      ? "hover:bg-destructive/15"
      : chipTone === "amber"
        ? "hover:bg-amber-500/20"
        : "hover:bg-background/80";

  return (
    <div className="space-y-2.5">
      {items.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {items.map((item) => (
            <span
              key={item}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${chipToneClass}`}
            >
              {chipIcon && <span className="shrink-0 opacity-80">{chipIcon}</span>}
              <span>{renderLabel(item)}</span>
              <button
                type="button"
                onClick={() => onRemove(item)}
                className={`rounded-full p-0.5 transition-colors cursor-pointer ${removeHoverClass}`}
                aria-label={`${removeAriaLabelPrefix} ${item}`}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      <form onSubmit={onAdd} className="flex items-center gap-2 min-w-0">
        <input
          type="text"
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="min-w-0 flex-1 h-9 rounded-xl border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground/75 outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/15"
        />
        <button
          type="submit"
          disabled={!value.trim()}
          aria-label={addAriaLabel}
          className="shrink-0 h-9 w-9 flex items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-2xs transition hover:opacity-92 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          <Plus size={16} />
        </button>
      </form>
    </div>
  );
}
