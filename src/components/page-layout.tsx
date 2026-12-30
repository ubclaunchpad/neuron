"use client";

import { ChevronLeft } from "lucide-react";
import * as React from "react";

import { DetailPanel } from "@/components/ui/detail-panel";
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
  // Default to the standard single-row header height (py-5 + text-xl + 1px border)
  // so SSR/initial paint of calc(100dvh - var(--page-header-h)) avoids a vertical
  // jump before hydration and useLayoutEffect measurement.
  const [headerHeight, setHeaderHeight] = React.useState(69);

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
  fill = false,
  ...props
}: React.ComponentProps<"main"> & {
  /**
   * Lays the content out as a column for a child that scrolls itself, such as
   * a list that loads more as it scrolls. Give that child `min-h-0 flex-1`.
   * Without this, a child's `h-full` can't resolve, the child grows to its
   * content and `main` scrolls instead, so the child never sees a scroll.
   */
  fill?: boolean;
}) {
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
        fill && "flex flex-col",
        className,
      )}
      {...props}
    />
  );
}

function PageLayoutAside({
  ariaLabel = "Page aside",
  ...props
}: Omit<React.ComponentProps<typeof DetailPanel>, "open" | "onOpenChange"> & {
  ariaLabel?: string;
}) {
  const { isOpen, setOpen } = usePageLayout();
  return (
    <DetailPanel
      open={isOpen}
      onOpenChange={setOpen}
      aria-label={ariaLabel}
      {...props}
    />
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
