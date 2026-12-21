"use client";

import { ChevronLeft } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { TypographyPageTitle } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { SidebarTrigger } from "./ui/sidebar";

type PageLayoutContextValue = {
  isOpen: boolean;
  setOpen: (open: boolean) => void;
  toggle: () => void;
  asideWidth: string;
  mainMinWidth: string;
  isPageScrolled: boolean;
  setIsPageScrolled: (isScrolled: boolean) => void;
  headerHeight: number;
  setHeaderHeight: (height: number) => void;
};

const PageLayoutContext = React.createContext<PageLayoutContextValue | null>(
  null,
);

function usePageLayout() {
  const ctx = React.useContext(PageLayoutContext);
  if (!ctx) throw new Error("usePageAside must be used within PageLayout");
  return ctx;
}

function PageLayout({
  className,
  style,
  children,
  asideWidth = "448px",
  mainMinWidth = "min(412px, 100svw)",
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  ...props
}: React.ComponentProps<"div"> & {
  asideWidth?: string;
  mainMinWidth?: string;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : uncontrolledOpen;

  const [isPageScrolled, setIsPageScrolled] = React.useState(false);
  const [headerHeight, setHeaderHeight] = React.useState(0);

  const setOpen = React.useCallback(
    (value: boolean) => {
      if (!isControlled) setUncontrolledOpen(value);
      onOpenChange?.(value);
    },
    [isControlled, onOpenChange],
  );

  const toggle = React.useCallback(() => setOpen(!isOpen), [setOpen, isOpen]);

  const state = isOpen ? "open" : "closed";

  const ctx = React.useMemo<PageLayoutContextValue>(
    () => ({
      isOpen,
      setOpen,
      toggle,
      asideWidth: asideWidth,
      mainMinWidth,
      setIsPageScrolled,
      isPageScrolled,
      headerHeight,
      setHeaderHeight,
    }),
    [
      isOpen,
      setOpen,
      toggle,
      asideWidth,
      mainMinWidth,
      setIsPageScrolled,
      isPageScrolled,
      headerHeight,
      setHeaderHeight,
    ],
  );

  return (
    <PageLayoutContext.Provider value={ctx}>
      <div
        data-slot="page-layout"
        data-state={state}
        style={
          {
            "--aside-w": asideWidth,
            "--main-min": mainMinWidth,
            "--main-offset": isOpen ? "var(--aside-w)" : "0px",
            "--page-header-h": `${headerHeight}px`,
            ...style,
          } as React.CSSProperties
        }
        className={cn(
          "bg-background relative flex min-h-svh max-h-svh max-w-svw overflow-auto flex-col",
          "[--page-gutter:--spacing(4)] md:[--page-gutter:--spacing(9)]",
          "transition-[margin-right] duration-200",
          "mr-(--main-offset) min-w-(--main-min)",
          className,
        )}
        {...props}
      >
        {children}
      </div>
    </PageLayoutContext.Provider>
  );
}

function PageLayoutHeader({
  className,
  children,
  border = "always",
  hideShadow = false,
  ...props
}: React.ComponentProps<"header"> & {
  border?: "always" | "never" | "scroll";
  hideShadow?: boolean;
}) {
  const { isPageScrolled, setHeaderHeight } = usePageLayout();
  const hideBorder =
    border === "never" || (border === "scroll" && !isPageScrolled);

  const headerRef = React.useRef<HTMLElement | null>(null);
  React.useLayoutEffect(() => {
    const el = headerRef.current;
    if (!el) return;

    const update = () => {
      setHeaderHeight(el.offsetHeight);
    };

    update();

    const ro = new ResizeObserver(update);
    ro.observe(el);

    return () => {
      ro.disconnect();
    };
  }, [setHeaderHeight]);

  return (
    <header
      ref={headerRef}
      data-slot="page-header"
      className={cn(
        "bg-background sticky top-0 z-30 border-b transition-[border-color] shadow-bottom",
        (hideShadow || !isPageScrolled) && "shadow-none",
        hideBorder && "border-transparent",
        className,
      )}
      {...props}
    >
      {children}
    </header>
  );
}

function PageLayoutHeaderContent({
  className,
  showBackButton,
  onBack,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showBackButton?: boolean;
  onBack?: () => void;
}) {
  const router = useRouter();
  return (
    <div
      className={cn(
        "mx-auto w-full min-w-0",
        "flex flex-wrap justify-auto items-center gap-2 py-5 px-(--page-gutter)",
        className,
      )}
      {...props}
    >
      <SidebarTrigger className="md:hidden"></SidebarTrigger>

      {showBackButton && (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Go back"
          type="button"
          onClick={onBack ?? (() => router.back())}
        >
          <ChevronLeft />
        </Button>
      )}

      {children}
    </div>
  );
}

function PageLayoutHeaderTitle({
  className,
  ...props
}: React.ComponentProps<"h3">) {
  return (
    <TypographyPageTitle
      data-slot="page-header-title"
      truncate
      className={className}
      {...props}
    />
  );
}

function PageLayoutContent({
  className,
  ...props
}: React.ComponentProps<"main">) {
  const { setIsPageScrolled } = usePageLayout();
  const mainRef = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    const element = mainRef.current;
    if (!element) return;

    const handleScroll = () => {
      setIsPageScrolled(element.scrollTop > 0);
    };

    element.addEventListener("scroll", handleScroll);
    handleScroll(); // Check initial state

    return () => element.removeEventListener("scroll", handleScroll);
  }, [setIsPageScrolled]);

  return (
    <main
      ref={mainRef}
      data-slot="page-main"
      tabIndex={-1}
      className={cn(
        "h-full min-h-0 overflow-y-auto",
        "[scrollbar-gutter:stable_both-edges] [-webkit-overflow-scrolling:touch] overscroll-contain [touch-action:pan-y] scroll-smooth",
        "transition-[padding-right] duration-200",
        className,
      )}
      {...props}
    />
  );
}

function PageLayoutAside({
  className,
  style,
  side = "right",
  ariaLabel = "Page aside",
  selectionKey,
  children,
  ...props
}: React.ComponentProps<"aside"> & {
  side?: "right" | "left";
  ariaLabel?: string;
  selectionKey?: string | null;
}) {
  const { isOpen, setOpen } = usePageLayout();
  const panel = React.useRef<HTMLElement>(null);
  const trigger = React.useRef<HTMLElement | null>(null);
  const triggerFallback = React.useRef<HTMLElement | null>(null);
  const focusedElement = React.useRef<HTMLElement | null>(null);
  const [fullScreen, setFullScreen] = React.useState(false);
  React.useLayoutEffect(() => {
    const aside = panel.current;
    if (!isOpen || !aside) return;
    const observer = new ResizeObserver(() =>
      setFullScreen(aside.offsetWidth >= document.documentElement.clientWidth),
    );
    observer.observe(aside);
    observer.observe(document.documentElement);
    return () => observer.disconnect();
  }, [isOpen]);
  React.useLayoutEffect(() => {
    if (!isOpen || !fullScreen || !panel.current) return;
    // Keep body-level portals available to menus and dialogs inside the panel.
    const hidden: HTMLElement[] = [];
    let child: HTMLElement = panel.current;
    while (child.parentElement && child.parentElement !== document.body) {
      for (const sibling of child.parentElement.children) {
        if (
          sibling !== child &&
          sibling instanceof HTMLElement &&
          !sibling.inert
        ) {
          hidden.push(sibling);
          sibling.setAttribute("inert", "");
        }
      }
      child = child.parentElement;
    }
    return () => {
      for (const el of hidden) el.removeAttribute("inert");
    };
  }, [isOpen, fullScreen]);
  React.useLayoutEffect(() => {
    const active = document.activeElement;
    const aside = panel.current;
    if (!isOpen || !aside || aside.contains(active)) return;
    // Resizing the page must not move focus out of a nested modal.
    if (
      active instanceof Element &&
      active.closest('[role="dialog"], [role="alertdialog"]')
    )
      return;
    triggerFallback.current = document.querySelector<HTMLElement>(
      '[data-slot="page-main"]',
    );
    delete aside.dataset.navTarget;
    if (active instanceof HTMLElement && active !== document.body)
      trigger.current = active;
    aside.focus({ preventScroll: true });
  }, [isOpen, selectionKey, fullScreen]);
  React.useEffect(() => {
    if (!isOpen) return;
    const aside = panel.current;
    return () => {
      if (aside) delete aside.dataset.navTarget;
      if (
        document.activeElement === document.body ||
        aside?.contains(document.activeElement)
      ) {
        const target = trigger.current?.isConnected
          ? trigger.current
          : triggerFallback.current;
        target?.focus({ preventScroll: true });
      }
      trigger.current = null;
      triggerFallback.current = null;
    };
  }, [isOpen]);

  React.useEffect(() => {
    if (!isOpen) return;
    // Actions and portalled dialogs can remove the focused control. Repair focus
    // only when it was lost to body, leaving deliberate focus changes alone.
    const observer = new MutationObserver(() => {
      if (
        focusedElement.current &&
        (!focusedElement.current.isConnected ||
          focusedElement.current.matches(":disabled, [data-disabled]")) &&
        document.activeElement === document.body
      ) {
        panel.current?.focus({ preventScroll: true });
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["disabled", "data-disabled"],
    });
    const handlePointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Element &&
        !panel.current?.contains(event.target) &&
        !event.target.closest('[role="dialog"], [role="alertdialog"]')
      )
        focusedElement.current = null;
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", handlePointerDown);
      focusedElement.current = null;
    };
  }, [isOpen]);

  const closedTransform =
    side === "right" ? "translate-x-full" : "-translate-x-full";

  return (
    <aside
      ref={panel}
      tabIndex={-1}
      onFocusCapture={(event) => {
        focusedElement.current = event.target;
      }}
      onBlurCapture={(event) => {
        if (
          event.relatedTarget instanceof HTMLElement &&
          event.relatedTarget !== document.body &&
          !event.currentTarget.contains(event.relatedTarget) &&
          !event.relatedTarget.closest('[role="dialog"], [role="alertdialog"]')
        ) {
          focusedElement.current = null;
        }
      }}
      onKeyDown={(event) => {
        // Portalled menus/dialogs manage their own keyboard interaction.
        if (
          fullScreen &&
          event.key === "Tab" &&
          !event.defaultPrevented &&
          event.currentTarget.contains(event.target as Node)
        ) {
          const controls = [
            ...event.currentTarget.querySelectorAll<HTMLElement>(
              "a[href],button,input,select,textarea,[tabindex]",
            ),
          ].filter(
            (el) =>
              el.tabIndex >= 0 &&
              !el.matches(":disabled") &&
              !el.closest("[inert]") &&
              el.getClientRects().length > 0,
          );
          const first = controls[0];
          const last = controls.at(-1);
          const active = document.activeElement;
          if (
            !first ||
            (event.shiftKey
              ? active === first || active === event.currentTarget
              : active === last)
          ) {
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
          }
        }
        if (
          event.key === "Escape" &&
          !event.defaultPrevented &&
          event.currentTarget.contains(event.target as Node)
        ) {
          event.stopPropagation();
          setOpen(false);
        }
      }}
      role={fullScreen ? "dialog" : "complementary"}
      aria-modal={fullScreen || undefined}
      aria-hidden={!isOpen}
      inert={!isOpen}
      aria-label={ariaLabel}
      data-slot="page-aside"
      data-state={isOpen ? "open" : "closed"}
      style={{ width: "min(var(--aside-w), 100dvw)", ...style }}
      className={cn(
        "fixed top-0 z-40 h-dvh border-0 bg-background shadow-lg outline-none",
        side === "right" ? "right-0 border-l" : "left-0 border-r",
        closedTransform,
        "data-[state=open]:translate-x-0 transition-transform duration-200 will-change-transform",
        className,
      )}
      {...props}
    >
      <div className="flex h-full flex-col">
        <div className="min-h-0 flex-1 overflow-auto">{children}</div>
      </div>
    </aside>
  );
}

function PageAsideTrigger({
  className,
  onClick,
  children,
  ...props
}: React.ComponentProps<typeof Button>) {
  const { toggle } = usePageLayout();

  return (
    <Button
      data-slot="page-aside-trigger"
      variant="ghost"
      size="icon-xs"
      className={className}
      onClick={(e) => {
        onClick?.(e);
        toggle();
      }}
      {...props}
    >
      {children ?? <span className="sr-only">Toggle Page Aside</span>}
    </Button>
  );
}

export {
  PageAsideTrigger,
  PageLayout,
  PageLayoutAside,
  PageLayoutContent,
  PageLayoutHeader,
  PageLayoutHeaderContent,
  PageLayoutHeaderTitle,
  usePageLayout as usePageAside,
};
