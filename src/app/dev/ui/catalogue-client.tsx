"use client";

import { useId, useState } from "react";
import {
  AlertTriangle,
  CircleX,
  Clock4Icon,
  LogOut,
  Moon,
  Plus,
  RotateCcw,
  Sun,
  Trash2,
  XIcon,
} from "lucide-react";
import InactiveGraphic from "@public/assets/graphics/inactive-graphic.svg";
import UnverifiedGraphic from "@public/assets/graphics/unverified-graphic.svg";
import { toast } from "sonner";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, PasswordInput } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLegend,
  FieldSeparator,
  FieldSet,
} from "@/components/ui/field";
import { DateInput, DateRangeInput } from "@/components/ui/date-input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import {
  Item,
  ItemContent,
  ItemTitle,
  ItemDescription,
} from "@/components/ui/item";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
import { SimpleTooltip } from "@/components/ui/tooltip";
import {
  TypographyXLTitle,
  TypographyLargeTitle,
  TypographyPageTitle,
  TypographyTitle,
  TypographyReg,
  TypographyRegBold,
  TypographySmall,
} from "@/components/ui/typography";
import {
  Aside,
  AsideHeading,
  AsideDivider,
  AsideHeader,
  AsideTitle,
  AsideDescription,
  AsideBody,
} from "@/components/aside";
import {
  DayGroupedList,
  type DayGroup,
} from "@/components/ui/day-grouped-list";
import {
  ListEmptyState,
  ListLoadingState,
  ListStateWrapper,
} from "@/components/ui/list-state";
import {
  ScheduleItemRow,
  ScheduleItemRowAccent,
  ScheduleItemRowActions,
  ScheduleItemRowBody,
  ScheduleItemRowColumns,
  ScheduleItemRowContent,
  ScheduleItemRowDescription,
  ScheduleItemRowTime,
  ScheduleItemRowTitle,
} from "@/components/ui/schedule-item-row";
import { SquareImageInput } from "@/components/ui/square-image-input";
import {
  StatusPage,
  StatusPageActions,
  StatusPageDescription,
  StatusPageHeader,
  StatusPageMedia,
  StatusPageTitle,
} from "@/components/ui/status-page";
import { Separator } from "@/components/ui/separator";
import {
  ENTITY_ACCENT_TOKENS,
  getEntityAccentColor,
} from "@/lib/entity-accent";
import { Temporal } from "@/lib/temporal";
import { cn } from "@/lib/utils";
import type { DateRange } from "react-day-picker";

function TermForm() {
  const id = useId();
  const [startDate, setStartDate] = useState<Date>();
  const [holiday, setHoliday] = useState(true);
  const [holidayDates, setHolidayDates] = useState<DateRange>();
  const [saved, setSaved] = useState(false);
  return (
    <form
      className="@container"
      onSubmit={(event) => {
        event.preventDefault();
        setSaved(true);
      }}
      onReset={() => {
        setStartDate(undefined);
        setHoliday(true);
        setHolidayDates(undefined);
        setSaved(false);
      }}
    >
      <FieldGroup>
        <div className="grid gap-4 @3xl:grid-cols-3">
          <Field>
            <Label htmlFor={`${id}-name`}>Term Name *</Label>
            <Input id={`${id}-name`} defaultValue="Spring 2026" required />
            <FieldDescription>Visible to all volunteers.</FieldDescription>
          </Field>
          <Field>
            <Label htmlFor={`${id}-start`}>Start date</Label>
            <DateInput
              id={`${id}-start`}
              value={startDate}
              onChange={setStartDate}
            />
          </Field>
          <Field>
            <Label htmlFor={`${id}-holiday`}>Holidays</Label>
            {holiday ? (
              <div className="flex items-center gap-2">
                <DateRangeInput
                  id={`${id}-holiday`}
                  value={holidayDates}
                  onChange={setHolidayDates}
                  className="min-w-0 flex-1"
                />
                <Button
                  variant="ghost-muted"
                  size="icon"
                  aria-label="Remove holiday"
                  onClick={() => {
                    setHoliday(false);
                    setHolidayDates(undefined);
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
            ) : (
              <div className="flex justify-start">
                <Button variant="outline" onClick={() => setHoliday(true)}>
                  <Plus />
                  Add holiday
                </Button>
              </div>
            )}
          </Field>
          <Field>
            <Label htmlFor={`${id}-status`}>Status</Label>
            <Select defaultValue="draft">
              <SelectTrigger id={`${id}-status`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="published">Published</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <Label htmlFor={`${id}-password`}>Password input</Label>
            <PasswordInput id={`${id}-password`} placeholder="Password" />
          </Field>
        </div>
        <FieldSeparator />
        <Field>
          <Label htmlFor={`${id}-notes`}>Notes</Label>
          <Textarea id={`${id}-notes`} placeholder="Add term notes" />
          <FieldDescription>Optional context for your team.</FieldDescription>
          <FieldError>
            Example validation: choose an end date after the start date.
          </FieldError>
        </Field>
        <div className="flex flex-wrap gap-6">
          <Label>
            <Checkbox defaultChecked />
            Enable registration
          </Label>
          <Label>
            <Switch defaultChecked />
            Publish term
          </Label>
        </div>
        <div className="flex items-center justify-end gap-2">
          <TypographySmall>
            {saved ? "Saved locally for this preview." : "Preview only"}
          </TypographySmall>
          <Button type="reset" variant="outline">
            Cancel
          </Button>
          <Button type="submit">Save</Button>
        </div>
      </FieldGroup>
    </form>
  );
}

const swatches = [
  ["background", "bg-background text-foreground"],
  ["card", "bg-card text-card-foreground"],
  ["muted", "bg-muted text-muted-foreground"],
  ["sidebar", "bg-sidebar text-sidebar-foreground"],
  ["accent", "bg-accent text-accent-foreground"],
  ["primary", "bg-primary text-primary-foreground"],
  ["primary-muted", "bg-primary-muted text-primary"],
  ["destructive", "bg-destructive text-destructive-foreground"],
  ["success", "bg-success-surface text-success-foreground"],
  ["warning", "bg-warning-surface text-warning-foreground"],
  ["info", "bg-info-surface text-info-foreground"],
] as const;

type DemoScheduleItem = {
  id: string;
  className: string;
  description: string;
  time: string;
  duration: string;
};

const DEMO_TODAY = Temporal.PlainDate.from("2026-09-15");
// 5 p.m. in Vancouver, which is 9 a.m. the next day in Tokyo.
const DEMO_AWAY_SHIFT = {
  startAt: Temporal.Instant.from("2026-09-16T00:00:00Z"),
  endAt: Temporal.Instant.from("2026-09-16T01:30:00Z"),
};

const DEMO_DAY_GROUPS: readonly DayGroup<DemoScheduleItem>[] = [
  {
    date: DEMO_TODAY,
    items: [
      {
        id: "demo-1",
        className: "Chair Yoga",
        description: "Gentle seated mobility and breathing exercises.",
        time: "9:30 a.m.",
        duration: "1 hour",
      },
      {
        id: "demo-2",
        className: "Art from the Heart",
        description: "Guided watercolor session in the community studio.",
        time: "1:00 p.m.",
        duration: "1 hr 30 min",
      },
    ],
  },
  {
    date: Temporal.PlainDate.from("2026-10-02"),
    items: [
      {
        id: "demo-3",
        className: "Music Therapy",
        description: "Group rhythm and sing-along in room 204.",
        time: "11:00 a.m.",
        duration: "45 mins",
      },
    ],
  },
];

const DEMO_ACCENT_ENTITIES = [
  { initials: "CY", name: "Chair Yoga", time: "9:30 a.m." },
  { initials: "AH", name: "Art from the Heart", time: "1:00 p.m." },
  { initials: "MT", name: "Music Therapy", time: "11:00 a.m." },
  { initials: "SB", name: "Strength & Balance", time: "2:30 p.m." },
] as const;

const ACCOUNT_STATUS_DEMOS = {
  inactive: {
    label: "Inactive",
    title: "Your account has been deactivated",
    body: "This may be because you are not an active volunteer for this term or for other administrative reasons.",
  },
  rejected: {
    label: "Rejected",
    title: "Your account request was not approved",
    body: "Your volunteer verification request has been declined.",
  },
  unverified: {
    label: "Unverified",
    title: "Your account is waiting for admin verification",
    body: "We’ll email you once your account is approved.",
  },
} as const;

function createSampleSquareImageUrl(): string {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const gradient = ctx.createLinearGradient(0, 0, 256, 256);
    gradient.addColorStop(0, "oklch(0.54 0.16 250)");
    gradient.addColorStop(1, "oklch(0.52 0.14 150)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
  }
  return canvas.toDataURL("image/png");
}

export function CatalogueClient() {
  const [confirmed, setConfirmed] = useState(0);
  const [selectedRow, setSelectedRow] = useState<string>("shift");
  const [demoImage, setDemoImage] = useState<string | null>(null);
  const [phase31Dark, setPhase31Dark] = useState(false);
  const [statusVariant, setStatusVariant] =
    useState<keyof typeof ACCOUNT_STATUS_DEMOS>("inactive");
  const activeStatusDemo = ACCOUNT_STATUS_DEMOS[statusVariant];

  return (
    <main className="mx-auto h-dvh max-w-7xl space-y-8 overflow-y-auto p-4 sm:p-8">
      <header className="space-y-2">
        <TypographyXLTitle>Neuron UI catalogue</TypographyXLTitle>
        <TypographyReg>
          Montserrat display · Inter body · 14px UI · 36px default controls
        </TypographyReg>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">Development only</Badge>
          <Button
            variant="outline"
            size="sm"
            render={<a href="#shared-patterns" />}
          >
            Jump to shared patterns
          </Button>
        </div>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>Typography ramp</CardTitle>
          <CardDescription>
            Standard Tailwind sizes, with semantic heading and body components.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            <TypographyXLTitle>XL title · 30px</TypographyXLTitle>
            <TypographyLargeTitle>Large title · 24px</TypographyLargeTitle>
            <TypographyPageTitle>Page title · 20px</TypographyPageTitle>
            <TypographyTitle>Section title · 16px</TypographyTitle>
            <TypographyReg>Body · 14px</TypographyReg>
            <TypographyRegBold>Emphasized body · 14px</TypographyRegBold>
            <div>
              <TypographySmall>Small copy · 12px</TypographySmall>
            </div>
            <div className="flex flex-wrap items-baseline gap-4">
              <span className="text-xs">12</span>
              <span className="text-sm">14</span>
              <span className="text-base">16</span>
              <span className="text-lg">18</span>
              <span className="text-xl">20</span>
              <span className="text-2xl">24</span>
              <span className="text-3xl">30</span>
            </div>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Semantic colors & status tokens</CardTitle>
          <CardDescription>
            Surface and foreground pairs preserve contrast.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {swatches.map(([name, classes]) => (
              <div
                key={name}
                className={`rounded-md border p-4 text-sm ${classes}`}
              >
                {name}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Form alignment & density</CardTitle>
          <CardDescription>
            Term-form mirror: edit, select dates, remove and restore holidays,
            save and reset.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TermForm />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Feedback layout</CardTitle>
          <CardDescription>
            Single messages and titled alerts use only the rows they need.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2">
            <Alert variant="destructive-soft">
              <CircleX />
              <AlertDescription>
                Email or password is incorrect.
              </AlertDescription>
            </Alert>
            <Alert variant="destructive-soft">
              <CircleX />
              <AlertDescription>
                This reset link is invalid or has expired. Request a new link to
                continue resetting your password.
              </AlertDescription>
            </Alert>
            <Alert>
              <CircleX />
              <AlertTitle>Check your details</AlertTitle>
              <AlertDescription>
                A titled alert keeps its icon beside both rows.
              </AlertDescription>
            </Alert>
            <div className="space-y-3">
              <TypographyRegBold>Field validation</TypographyRegBold>
              <FieldError errors={{ message: "Please fill out this field." }} />
              <div className="max-w-xs">
                <FieldError
                  errors={{
                    message:
                      "Choose a password with at least eight characters before continuing to confirm your account details.",
                  }}
                />
              </div>
              <FieldError
                errors={[
                  { message: "Choose a start date." },
                  { message: "Choose an end date after the start date." },
                ]}
              />
            </div>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Toasts</CardTitle>
          <CardDescription>
            Neutral surface for every variant; success, warning, and error color
            only the built-in icon. Press to preview; the semantic samples use
            real call-site copy.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => toast("This is a plain toast.")}
            >
              Plain
            </Button>
            <Button
              variant="outline"
              onClick={() => toast.success("Class published.")}
            >
              Success
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                toast.warning("Profile saved, but your email wasn't changed.")
              }
            >
              Warning
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                toast.error("Service temporarily unavailable", {
                  description: "Please try again shortly.",
                })
              }
            >
              Error
            </Button>
            <Button
              variant="outline"
              onClick={() => toast.info("No volunteers to export yet.")}
            >
              Info
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Validation focus states</CardTitle>
          <CardDescription>
            Unfocused errors use a soft border. Focus each field to see its
            stronger border and error ring.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-6 sm:grid-cols-2">
            <Field>
              <Label htmlFor="invalid-email">Email</Label>
              <Input
                id="invalid-email"
                aria-invalid="true"
                aria-describedby="invalid-email-error"
                placeholder="Email address"
              />
              <FieldError
                id="invalid-email-error"
                errors={{ message: "Enter a valid email address." }}
              />
            </Field>
            <Field>
              <Label htmlFor="invalid-password">Password</Label>
              <PasswordInput
                id="invalid-password"
                aria-invalid="true"
                aria-describedby="invalid-password-error"
                placeholder="Password"
              />
              <FieldError
                id="invalid-password-error"
                errors={{ message: "Enter your password." }}
              />
            </Field>
            <Field>
              <Label htmlFor="invalid-notes">Notes</Label>
              <Textarea
                id="invalid-notes"
                aria-invalid="true"
                aria-describedby="invalid-notes-error"
                placeholder="Notes"
              />
              <FieldError
                id="invalid-notes-error"
                errors={{ message: "Add a note before continuing." }}
              />
            </Field>
            <Field>
              <Label htmlFor="invalid-status">Status</Label>
              <Select>
                <SelectTrigger
                  id="invalid-status"
                  aria-invalid="true"
                  aria-describedby="invalid-status-error"
                >
                  <SelectValue placeholder="Select a status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="published">Published</SelectItem>
                </SelectContent>
              </Select>
              <FieldError
                id="invalid-status-error"
                errors={{ message: "Choose a status." }}
              />
            </Field>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Buttons</CardTitle>
          <CardDescription>
            All variants and sizes; small controls keep the same 14px baseline.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {(
              [
                "default",
                "destructive",
                "destructive-outline",
                "outline",
                "outline-muted",
                "secondary",
                "ghost",
                "ghost-muted",
                "outline-primary",
                "sidebar",
                "link",
                "link-emphasis",
                "link-muted",
              ] as const
            ).map((variant) => (
              <div key={variant} className="flex flex-wrap items-center gap-2">
                {(
                  [
                    "sm",
                    "default",
                    "lg",
                    "icon-xs",
                    "icon-sm",
                    "icon",
                    "icon-lg",
                  ] as const
                ).map((size) => (
                  <Button
                    key={size}
                    variant={variant}
                    size={size}
                    aria-label={`${variant} ${size}`}
                  >
                    {size.startsWith("icon") ? <Plus /> : `${variant} ${size}`}
                  </Button>
                ))}
              </div>
            ))}
            <Button pending>Saving</Button>
            <Button disabled>Disabled</Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Badges</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {(
              [
                "default",
                "secondary",
                "destructive",
                "outline",
                "notification",
                "filter",
                "colored",
                "colored-outline",
              ] as const
            ).map((variant) => (
              <div key={variant} className="flex flex-wrap gap-2">
                {(
                  [
                    "default",
                    "muted",
                    "emphasis",
                    "primary",
                    "success",
                    "warning",
                    "error",
                    "info",
                  ] as const
                ).map((color) => (
                  <Badge key={color} variant={variant} color={color}>
                    {variant} / {color}
                  </Badge>
                ))}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Toggles & tabs</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2">
              {(["sm", "default", "lg", "icon"] as const).map((size) => (
                <Toggle key={size} size={size} aria-label={`Toggle ${size}`}>
                  {size === "icon" ? <Plus className="size-4" /> : size}
                </Toggle>
              ))}
            </div>
            <ToggleGroup defaultValue="week" variant="tab">
              <ToggleGroupItem value="day">Day</ToggleGroupItem>
              <ToggleGroupItem value="week">Week</ToggleGroupItem>
            </ToggleGroup>
            {(["default", "line", "sidebar"] as const).map((variant) => (
              <Tabs
                key={variant}
                defaultValue="schedule"
                variant={variant === "sidebar" ? "sidebar" : "default"}
              >
                <TabsList variant={variant}>
                  <TabsTrigger
                    value="schedule"
                    variant={variant === "sidebar" ? "sidebar" : "default"}
                  >
                    Schedule
                  </TabsTrigger>
                  <TabsTrigger
                    value="coverage"
                    variant={variant === "sidebar" ? "sidebar" : "default"}
                  >
                    Coverage
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="schedule">
                  {variant} schedule panel
                </TabsContent>
                <TabsContent value="coverage">Coverage panel</TabsContent>
              </Tabs>
            ))}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Avatars & content</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-5">
            {(["circle", "rounded", "lg"] as const).map((shape) => (
              <div key={shape} className="flex flex-wrap items-center gap-3">
                {(
                  ["sm", "default", "md", "lg", "xl", "2xl", "full"] as const
                ).map((size) => (
                  <div key={size} className="w-20">
                    <Avatar shape={shape} size={size}>
                      <AvatarFallback>NR</AvatarFallback>
                    </Avatar>
                    <TypographySmall>
                      {shape} / {size}
                    </TypographySmall>
                  </div>
                ))}
              </div>
            ))}
            <Item>
              <ItemContent>
                <ItemTitle>Spring term</ItemTitle>
                <ItemDescription>
                  Item title and supporting copy.
                </ItemDescription>
              </ItemContent>
            </Item>
            {(["default", "sm"] as const).map((size) => (
              <Empty key={size} size={size}>
                <EmptyHeader>
                  <EmptyTitle>No shifts yet</EmptyTitle>
                  <EmptyDescription>{size} empty state</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ))}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Overlays & aside</CardTitle>
          <CardDescription>
            Keyboard-accessible interactive surfaces.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-3">
            <Dialog>
              <DialogTrigger render={<Button />}>
                Open term dialog
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Add a new term</DialogTitle>
                  <DialogDescription>
                    Review typography and form alignment in a dialog.
                  </DialogDescription>
                </DialogHeader>
                <TermForm />
                <DialogFooter>
                  <DialogClose render={<Button variant="outline" />}>
                    Close
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <ConfirmDialog
              title="Remove preview?"
              description="This only increments a local preview counter."
              confirmLabel="Remove"
              confirmVariant="destructive"
            >
              <Button
                variant="destructive-outline"
                onClick={() => setConfirmed(confirmed + 1)}
              >
                Confirm action ({confirmed})
              </Button>
            </ConfirmDialog>
            <Popover>
              <PopoverTrigger render={<Button variant="outline" />}>
                Open popover
              </PopoverTrigger>
              <PopoverContent>
                <TypographyTitle>Popover heading</TypographyTitle>
                <TypographyReg>Supporting UI copy.</TypographyReg>
              </PopoverContent>
            </Popover>
            <SimpleTooltip content="Helpful context">
              <Button variant="outline">Hover for tooltip</Button>
            </SimpleTooltip>
          </div>
          <Aside>
            <AsideHeader>
              <AsideHeading>
                <AsideTitle>Aside preview</AsideTitle>
                <AsideDescription>
                  Section titles inherit the display typography.
                </AsideDescription>
              </AsideHeading>
              <AsideDivider />
            </AsideHeader>
            <AsideBody>
              <TypographyReg>
                Schedule details and supporting actions.
              </TypographyReg>
            </AsideBody>
          </Aside>
        </CardContent>
      </Card>
      <section
        id="shared-patterns"
        className={cn(
          "scroll-mt-8 space-y-6 rounded-xl border bg-background p-6 text-foreground",
          phase31Dark && "dark",
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <TypographyLargeTitle>Shared UI patterns</TypographyLargeTitle>
            <TypographyReg>
              Consolidated showcase of semantic entity accents, ScheduleItemRow,
              DayGroupedList &amp; ListState, StatusPage, and SquareImageInput.
            </TypographyReg>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPhase31Dark((prev) => !prev)}
            >
              {phase31Dark ? <Sun /> : <Moon />}
              <span>{phase31Dark ? "Light surface" : "Dark surface"}</span>
            </Button>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Shared feature patterns</CardTitle>
            <CardDescription>
              Inspect theme-aware accent tokens, clickable schedule rows,
              grouped list states, standalone status screens, and square image
              uploads.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-8">
              <div className="space-y-4">
                <div className="space-y-1">
                  <TypographyTitle>
                    1. Semantic entity accents (getEntityAccentColor)
                  </TypographyTitle>
                  <TypographySmall>
                    OKLCH CSS variables (--entity-accent-1..16) replacing the
                    hardcoded Material hex array across AvatarFallback,
                    FullCalendar, and schedule/coverage rows.
                  </TypographySmall>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
                  {ENTITY_ACCENT_TOKENS.map((token, index) => (
                    <div
                      key={token}
                      style={{ backgroundColor: token }}
                      className="rounded-md border p-3 text-xs font-medium text-primary-foreground"
                    >
                      accent-{index + 1}
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  {DEMO_ACCENT_ENTITIES.map((entity) => (
                    <div
                      key={entity.name}
                      className="flex items-center gap-2 rounded-md border bg-card px-3 py-2"
                    >
                      <Avatar size="sm" shape="circle">
                        <AvatarFallback>{entity.initials}</AvatarFallback>
                      </Avatar>
                      <span
                        aria-hidden="true"
                        className="h-3 w-1 shrink-0 rounded-full"
                        style={{
                          backgroundColor: getEntityAccentColor(entity.name),
                        }}
                      />
                      <span className="text-xs font-medium">{entity.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {entity.time}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <Separator />

              <div className="space-y-4">
                <div className="space-y-1">
                  <TypographyTitle>
                    2. Slot-based ScheduleItemRow (Shift, Coverage, Dashboard)
                  </TypographyTitle>
                  <TypographySmall>
                    Click any row to toggle selection ({selectedRow}). Actions
                    sit cleanly above the full-card overlay button without
                    flex-1! hacks.
                  </TypographySmall>
                </div>
                <div className="space-y-3">
                  <ScheduleItemRow
                    selected={selectedRow === "shift"}
                    openLabel="Select shift row preview"
                    onOpen={() => setSelectedRow("shift")}
                  >
                    <ScheduleItemRowBody>
                      <ScheduleItemRowAccent seed="Chair Yoga" />
                      <ScheduleItemRowTime
                        primary="9:30 a.m."
                        secondary="1 hour"
                      />
                      <ScheduleItemRowContent>
                        <ScheduleItemRowTitle>Chair Yoga</ScheduleItemRowTitle>
                        <ScheduleItemRowDescription>
                          ShiftItem layout with check-in status badge.
                        </ScheduleItemRowDescription>
                      </ScheduleItemRowContent>
                    </ScheduleItemRowBody>
                    <ScheduleItemRowActions>
                      <Badge variant="colored-outline" color="success">
                        Checked in
                      </Badge>
                    </ScheduleItemRowActions>
                  </ScheduleItemRow>

                  <ScheduleItemRow
                    selected={selectedRow === "shift-away"}
                    openLabel="Select shift row away from Vancouver preview"
                    onOpen={() => setSelectedRow("shift-away")}
                  >
                    <ScheduleItemRowBody>
                      <ScheduleItemRowAccent seed="Rhythm Circle" />
                      <ScheduleItemRowTime
                        startAt={DEMO_AWAY_SHIFT.startAt}
                        endAt={DEMO_AWAY_SHIFT.endAt}
                        timeZone="Asia/Tokyo"
                      />
                      <ScheduleItemRowContent>
                        <ScheduleItemRowTitle>
                          Rhythm Circle
                        </ScheduleItemRowTitle>
                        <ScheduleItemRowDescription>
                          Viewed from Tokyo, the time column names the zone, so
                          a lone description like this one can wrap onto a
                          second line beside it.
                        </ScheduleItemRowDescription>
                      </ScheduleItemRowContent>
                    </ScheduleItemRowBody>
                  </ScheduleItemRow>

                  <ScheduleItemRow
                    selected={selectedRow === "shift-checkin"}
                    openLabel="Select shift check-in row preview"
                    onOpen={() => setSelectedRow("shift-checkin")}
                  >
                    <ScheduleItemRowBody>
                      <ScheduleItemRowAccent seed="Strength & Balance" />
                      <ScheduleItemRowTime
                        primary="2:30 p.m."
                        secondary="45 mins"
                      />
                      <ScheduleItemRowContent>
                        <ScheduleItemRowTitle>
                          Strength &amp; Balance
                        </ScheduleItemRowTitle>
                        <ScheduleItemRowDescription>
                          ShiftItem with interactive CheckInButton above
                          overlay.
                        </ScheduleItemRowDescription>
                      </ScheduleItemRowContent>
                    </ScheduleItemRowBody>
                    <ScheduleItemRowActions>
                      <Button
                        variant="outline-primary"
                        onClick={() => setSelectedRow("shift-checkin")}
                      >
                        <Clock4Icon />
                        <span>Check In</span>
                      </Button>
                    </ScheduleItemRowActions>
                  </ScheduleItemRow>

                  <ScheduleItemRow
                    selected={selectedRow === "coverage"}
                    openLabel="Select coverage row preview"
                    onOpen={() => setSelectedRow("coverage")}
                  >
                    <ScheduleItemRowBody>
                      <ScheduleItemRowAccent seed="Art from the Heart" />
                      <ScheduleItemRowTime
                        primary="1:00 p.m."
                        secondary="1 hr 30 min"
                      />
                      <ScheduleItemRowColumns>
                        <ScheduleItemRowContent>
                          <ScheduleItemRowTitle size="lg">
                            Art from the Heart
                          </ScheduleItemRowTitle>
                          <ScheduleItemRowDescription>
                            Instructor: Jordan Lee
                          </ScheduleItemRowDescription>
                          <ScheduleItemRowDescription>
                            Volunteer(s): Sam Rivera
                          </ScheduleItemRowDescription>
                        </ScheduleItemRowContent>
                        <ScheduleItemRowContent>
                          <ScheduleItemRowTitle>
                            Requested by:{" "}
                            <span className="font-bold">Alex Kim</span>
                          </ScheduleItemRowTitle>
                          <ScheduleItemRowDescription>
                            Requested on: Sep 12, 2026
                          </ScheduleItemRowDescription>
                        </ScheduleItemRowContent>
                      </ScheduleItemRowColumns>
                    </ScheduleItemRowBody>
                    <ScheduleItemRowActions className="min-w-24">
                      <Button
                        variant="outline"
                        onClick={() => setSelectedRow("coverage")}
                      >
                        <Plus aria-hidden />
                        Cover
                      </Button>
                    </ScheduleItemRowActions>
                  </ScheduleItemRow>

                  <ScheduleItemRow
                    selected={selectedRow === "dashboard"}
                    openLabel="Select dashboard coverage row preview"
                    onOpen={() => setSelectedRow("dashboard")}
                  >
                    <ScheduleItemRowBody>
                      <ScheduleItemRowAccent seed="Music Therapy" />
                      <ScheduleItemRowTime
                        primary="11:00 a.m."
                        secondary="45 mins"
                      />
                      <ScheduleItemRowContent>
                        <ScheduleItemRowTitle>
                          Music Therapy
                        </ScheduleItemRowTitle>
                        <ScheduleItemRowDescription>
                          DashboardCoverageItem reusing FillCoverageButton &amp;
                          WithdrawCoverageButton.
                        </ScheduleItemRowDescription>
                      </ScheduleItemRowContent>
                    </ScheduleItemRowBody>
                    <ScheduleItemRowActions>
                      <Button
                        variant="outline"
                        onClick={() => setSelectedRow("dashboard")}
                      >
                        <Plus />
                        <span>Cover</span>
                      </Button>
                      <Button
                        variant="destructive-outline"
                        onClick={() => setSelectedRow("dashboard")}
                      >
                        <XIcon />
                        <span>Withdraw</span>
                      </Button>
                    </ScheduleItemRowActions>
                  </ScheduleItemRow>
                </div>
              </div>

              <Separator />

              <div className="space-y-4">
                <div className="space-y-1">
                  <TypographyTitle>
                    3. DayGroupedList &amp; shared ListState primitives
                  </TypographyTitle>
                  <TypographySmall>
                    Deduplicates day-grouped headers, month transitions, today
                    highlights, compact dashboard density, loading spinner, and
                    empty states.
                  </TypographySmall>
                </div>
                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="rounded-lg border p-4">
                    <TypographyRegBold>
                      Default density (Schedule / Coverage)
                    </TypographyRegBold>
                    <DayGroupedList
                      groups={DEMO_DAY_GROUPS}
                      today={DEMO_TODAY}
                      showMonthOnChange
                      renderItem={(item) => (
                        <ScheduleItemRow
                          key={item.id}
                          selected={selectedRow === item.id}
                          openLabel={`Select ${item.className}`}
                          onOpen={() => setSelectedRow(item.id)}
                        >
                          <ScheduleItemRowBody>
                            <ScheduleItemRowAccent seed={item.className} />
                            <ScheduleItemRowTime
                              primary={item.time}
                              secondary={item.duration}
                            />
                            <ScheduleItemRowContent>
                              <ScheduleItemRowTitle>
                                {item.className}
                              </ScheduleItemRowTitle>
                              <ScheduleItemRowDescription>
                                {item.description}
                              </ScheduleItemRowDescription>
                            </ScheduleItemRowContent>
                          </ScheduleItemRowBody>
                        </ScheduleItemRow>
                      )}
                    />
                  </div>
                  <div className="space-y-4">
                    <div className="rounded-lg border p-4">
                      <TypographyRegBold>
                        Compact density (Dashboard card)
                      </TypographyRegBold>
                      <DayGroupedList
                        density="compact"
                        groups={DEMO_DAY_GROUPS.slice(0, 1)}
                        today={DEMO_TODAY}
                        renderItem={(item) => (
                          <ScheduleItemRow
                            key={`compact-${item.id}`}
                            selected={selectedRow === `compact-${item.id}`}
                            openLabel={`Select compact ${item.className}`}
                            onOpen={() => setSelectedRow(`compact-${item.id}`)}
                          >
                            <ScheduleItemRowBody>
                              <ScheduleItemRowAccent seed={item.className} />
                              <ScheduleItemRowTime
                                primary={item.time}
                                secondary={item.duration}
                              />
                              <ScheduleItemRowContent>
                                <ScheduleItemRowTitle>
                                  {item.className}
                                </ScheduleItemRowTitle>
                                <ScheduleItemRowDescription>
                                  {item.description}
                                </ScheduleItemRowDescription>
                              </ScheduleItemRowContent>
                            </ScheduleItemRowBody>
                          </ScheduleItemRow>
                        )}
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-lg border">
                        <ListEmptyState query="chair yoga" />
                      </div>
                      <div className="rounded-lg border">
                        <ListLoadingState />
                      </div>
                      <div className="rounded-lg border">
                        <ListStateWrapper>No more results</ListStateWrapper>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <Separator />

              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <TypographyTitle>
                      4. Shared StatusPage &amp; error.tsx
                    </TypographyTitle>
                    <TypographySmall>
                      Unifies inactive, rejected, unverified, and error boundary
                      screens with Lucide icons.
                    </TypographySmall>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(
                      Object.keys(ACCOUNT_STATUS_DEMOS) as Array<
                        keyof typeof ACCOUNT_STATUS_DEMOS
                      >
                    ).map((key) => (
                      <Button
                        key={key}
                        size="sm"
                        variant={statusVariant === key ? "default" : "outline"}
                        onClick={() => setStatusVariant(key)}
                      >
                        {ACCOUNT_STATUS_DEMOS[key].label}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <StatusPage variant="embedded">
                    <StatusPageMedia variant="icon" tone="destructive">
                      <AlertTriangle aria-hidden="true" />
                    </StatusPageMedia>
                    <StatusPageHeader>
                      <StatusPageTitle tone="default">
                        Something went wrong
                      </StatusPageTitle>
                      <StatusPageDescription>
                        An unexpected error occurred while loading this page.
                        Try again, or refresh the page if the problem persists.
                      </StatusPageDescription>
                    </StatusPageHeader>
                    <StatusPageActions>
                      <Button>
                        <RotateCcw />
                        <span>Try again</span>
                      </Button>
                    </StatusPageActions>
                  </StatusPage>

                  <StatusPage variant="embedded">
                    <StatusPageMedia>
                      {statusVariant === "unverified" ? (
                        <UnverifiedGraphic aria-hidden="true" />
                      ) : (
                        <InactiveGraphic aria-hidden="true" />
                      )}
                    </StatusPageMedia>
                    <StatusPageHeader>
                      <StatusPageTitle>
                        {activeStatusDemo.title}
                      </StatusPageTitle>
                      <StatusPageDescription>
                        {activeStatusDemo.body}{" "}
                        <Button
                          variant="link"
                          render={<a href="mailto:bwp@gmail.com" />}
                        >
                          <strong>bwp@gmail.com</strong>
                        </Button>
                      </StatusPageDescription>
                    </StatusPageHeader>
                    <StatusPageActions>
                      <Button>
                        <LogOut />
                        <span>Log Out</span>
                      </Button>
                    </StatusPageActions>
                  </StatusPage>
                </div>
              </div>

              <Separator />

              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <TypographyTitle>
                      5. Shared SquareImageInput
                    </TypographyTitle>
                    <TypographySmall>
                      Shared square-cropped Dropzone + Avatar preview used by
                      ClassImageInput and ProfileImageInput.
                    </TypographySmall>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setDemoImage(
                        demoImage ? null : createSampleSquareImageUrl(),
                      )
                    }
                  >
                    {demoImage ? "Clear sample" : "Load sample image"}
                  </Button>
                </div>
                <FieldSet>
                  <FieldLegend variant="label">
                    Cover / Profile image
                  </FieldLegend>
                  <FieldDescription>
                    Images are center-cropped to a square preview.
                  </FieldDescription>
                  <SquareImageInput
                    value={demoImage}
                    onChange={setDemoImage}
                    imageLabel="demo cover image"
                    fallbackText="NR"
                    alt="Demo cover image"
                  />
                </FieldSet>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>
    </main>
  );
}
