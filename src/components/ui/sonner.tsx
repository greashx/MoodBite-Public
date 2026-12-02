import { useEffect } from "react";
import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const DEFAULT_TOAST_SWIPE_DIRECTIONS: NonNullable<ToasterProps["swipeDirections"]> = [
  "top",
  "left",
  "right",
];

const Toaster = ({
  swipeDirections = DEFAULT_TOAST_SWIPE_DIRECTIONS,
  closeButton = false,
  ...props
}: ToasterProps) => {
  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-sonner-toast]")) {
        // Clear any active text selection so Sonner's onPointerMove doesn't abort swipe gestures
        window.getSelection?.()?.removeAllRanges?.();
      }
    };

    window.addEventListener("pointerdown", handlePointerDown, { capture: true, passive: true });
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, { capture: true });
    };
  }, []);

  return (
    <Sonner
      className="toaster group"
      closeButton={closeButton}
      swipeDirections={swipeDirections}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg select-none touch-none",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
