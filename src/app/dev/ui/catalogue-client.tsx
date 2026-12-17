"use client";

import { useId, useState } from "react";
import { AlertTriangle, CircleX, Plus, RotateCcw, Trash2 } from "lucide-react";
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
import { DatePicker, DateRangePicker } from "@/components/ui/date-input";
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
  AsideContainer,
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
import { ENTITY_ACCENT_TOKENS } from "@/lib/entity-accent";
import { Temporal } from "@/lib/temporal";

function TermForm() {
  const id = useId();
  const [holiday, setHoliday] = useState(true);
  const [saved, setSaved] = useState(false);
  return (
    <form
      className="@container"
      onSubmit={(event) => {
        event.preventDefault();
        setSaved(true);
      }}
      onReset={() => {
        setHoliday(true);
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
            <DatePicker id={`${id}-start`} />
          </Field>
          <Field>
            <Label htmlFor={`${id}-holiday`}>Holidays</Label>
            {holiday ? (
              <div className="flex items-center gap-2">
                <DateRangePicker
                  id={`${id}-holiday`}
                  className="min-w-0 flex-1"
                />
                <Button
                  variant="ghost-muted"
                  size="icon"
                  aria-label="Remove holiday"
                  onClick={() => setHoliday(false)}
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
    date: DEMO_TODAY.add({ days: 2 }),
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

export function CatalogueClient() {
  const [confirmed, setConfirmed] = useState(0);
  const [selectedRow, setSelectedRow] = useState<string>("demo-1");
  const [demoImage, setDemoImage] = useState<string | null>(null);
  return (
    <main className="mx-auto h-dvh max-w-7xl space-y-8 overflow-y-auto p-4 sm:p-8">
      <header className="space-y-2">
        <TypographyXLTitle>Neuron UI catalogue</TypographyXLTitle>
        <TypographyReg>
          Montserrat display · Inter body · 14px UI · 36px default controls
        </TypographyReg>
        <Badge variant="secondary">Development only</Badge>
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
          <div className="mt-6 space-y-2">
            <TypographyRegBold>Entity accents</TypographyRegBold>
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
            <ToggleGroup type="single" defaultValue="week" variant="tab">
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
          <AsideContainer hideClose>
            <AsideHeader>
              <AsideTitle>Aside preview</AsideTitle>
              <AsideDescription>
                Section titles inherit the display typography.
              </AsideDescription>
            </AsideHeader>
            <AsideBody>
              <TypographyReg>
                Schedule details and supporting actions.
              </TypographyReg>
            </AsideBody>
          </AsideContainer>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Shared schedule rows & grouped lists</CardTitle>
          <CardDescription>
            Slot-based ScheduleItemRow, DayGroupedList, and ListState patterns.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-6">
            <div className="space-y-3">
              <TypographyRegBold>
                Interactive rows (selected: {selectedRow})
              </TypographyRegBold>
              <ScheduleItemRow
                selected={selectedRow === "shift"}
                openLabel="Select shift row preview"
                onOpen={() => setSelectedRow("shift")}
              >
                <ScheduleItemRowBody>
                  <ScheduleItemRowAccent seed="Chair Yoga" />
                  <ScheduleItemRowTime primary="9:30 a.m." secondary="1 hour" />
                  <ScheduleItemRowContent>
                    <ScheduleItemRowTitle>Chair Yoga</ScheduleItemRowTitle>
                    <ScheduleItemRowDescription>
                      Single-column schedule row with interactive selection.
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
                        Requested by: Alex Kim
                      </ScheduleItemRowTitle>
                      <ScheduleItemRowDescription>
                        Requested on: Sep 12, 2026
                      </ScheduleItemRowDescription>
                    </ScheduleItemRowContent>
                  </ScheduleItemRowColumns>
                </ScheduleItemRowBody>
                <ScheduleItemRowActions>
                  <Button
                    variant="outline"
                    onClick={() => setSelectedRow("coverage")}
                  >
                    <Plus />
                    <span>Cover</span>
                  </Button>
                </ScheduleItemRowActions>
              </ScheduleItemRow>
            </div>
            <div className="space-y-2">
              <TypographyRegBold>DayGroupedList</TypographyRegBold>
              <DayGroupedList
                groups={DEMO_DAY_GROUPS}
                today={DEMO_TODAY}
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
            <div className="grid gap-4 sm:grid-cols-3">
              <ListEmptyState query="chair yoga" />
              <ListLoadingState />
              <ListStateWrapper>No more results</ListStateWrapper>
            </div>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Status page & square image uploader</CardTitle>
          <CardDescription>
            Shared standalone status screen and square-cropped image input.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-6">
            <StatusPage variant="embedded">
              <StatusPageMedia variant="icon" tone="destructive">
                <AlertTriangle aria-hidden="true" />
              </StatusPageMedia>
              <StatusPageHeader>
                <StatusPageTitle tone="default">
                  Something went wrong
                </StatusPageTitle>
                <StatusPageDescription>
                  An unexpected error occurred while loading this preview. Try
                  again to recover cleanly.
                </StatusPageDescription>
              </StatusPageHeader>
              <StatusPageActions>
                <Button onClick={() => setConfirmed((count) => count + 1)}>
                  <RotateCcw />
                  <span>Try again ({confirmed})</span>
                </Button>
              </StatusPageActions>
            </StatusPage>
            <FieldSet>
              <FieldLegend variant="label">Square image uploader</FieldLegend>
              <FieldDescription>
                Images are center-cropped to a square preview.
              </FieldDescription>
              <SquareImageInput
                value={demoImage}
                onChange={setDemoImage}
                fallbackText="NR"
                alt="Demo cover image"
              />
            </FieldSet>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
