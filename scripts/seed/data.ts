import type { CreateSchedule } from "@/models/api/schedule";
import type { CLASS_CATEGORIES } from "@/components/classes/constants";
import type {
  CoverageRequestCategory,
  CoverageStatus,
} from "@/models/api/coverage";
import type { z } from "zod";

// Everything here is invented except the venues, which are public places. The
// repository is public: never add real participants, staff, contact details, or
// program copy.

export const SEED_PASSWORD = "password123";
export const seedEmail = (key: string) => `${key}@neuron.local`;

export const admins = {
  admin: ["Avery", "Stone"],
  "admin.two": ["Morgan", "Ellis"],
} as const satisfies Record<string, readonly [string, string]>;

export const instructors = {
  instructor: ["Naomi", "Takahashi"],
  "claire.tremblay": ["Claire", "Tremblay"],
  "david.kowalski": ["David", "Kowalski"],
  "marcus.chen": ["Marcus", "Chen"],
  "priya.patel": ["Priya", "Patel"],
  "samuel.okafor": ["Samuel", "Okafor"],
} as const satisfies Record<string, readonly [string, string]>;

/** `free` is the weekly availability: weekdays (1 = Monday) and local hours. */
type SeedVolunteer = {
  name: readonly [string, string];
  status?: "unverified" | "rejected" | "inactive";
  preferredName?: string;
  pronouns?: string;
  city?: string;
  bio?: string;
  hours?: number;
  free?: { days: readonly number[]; from: number; to: number };
};

const weekdays = [1, 2, 3, 4, 5];

export const volunteers = {
  volunteer: {
    name: ["Taylor", "Rivera"],
    pronouns: "they/them",
    city: "Vancouver",
    bio: "Kinesiology student who enjoys helping people stay active.",
    hours: 6,
    free: { days: weekdays, from: 8, to: 18 },
  },
  "amara.mensah": {
    name: ["Amara", "Mensah"],
    pronouns: "she/her",
    city: "Surrey",
    bio: "Retired teacher and keen gardener.",
    hours: 4,
    free: { days: [1, 3, 5], from: 8, to: 15 },
  },
  "chloe.bouchard": {
    name: ["Chloe", "Bouchard"],
    city: "New Westminster",
    bio: "Loves art, music, and long conversations.",
    hours: 3,
    free: { days: [2, 4], from: 10, to: 17 },
  },
  "ethan.nakamura": {
    name: ["Ethan", "Nakamura"],
    pronouns: "he/him",
    city: "Vancouver",
    bio: "Physiotherapy assistant.",
    hours: 5,
    free: { days: weekdays, from: 9, to: 13 },
  },
  "liam.oconnor": {
    name: ["Liam", "O'Connor"],
    city: "Burnaby",
    bio: "Plays the fiddle and drums.",
    hours: 2,
    free: { days: [2, 3], from: 12, to: 20 },
  },
  "lucas.singh": {
    name: ["Lucas", "Singh"],
    pronouns: "he/him",
    city: "Coquitlam",
    hours: 4,
    free: { days: weekdays, from: 8, to: 12 },
  },
  "maya.lin": {
    name: ["Maya", "Lin"],
    pronouns: "she/her",
    city: "Vancouver",
    bio: "Dietetics student.",
    hours: 6,
    free: { days: [1, 2, 4, 5], from: 9, to: 17 },
  },
  "noah.bergman": {
    name: ["Noah", "Bergman"],
    city: "North Vancouver",
    bio: "Happy to help with setup and tech support.",
    hours: 3,
    free: { days: [4, 5], from: 8, to: 18 },
  },
  "sofia.moreno": {
    name: ["Sofia", "Moreno"],
    preferredName: "Sofi",
    pronouns: "she/they",
    city: "Richmond",
    hours: 5,
    free: { days: weekdays, from: 10, to: 16 },
  },
  "zoe.katz": {
    name: ["Zoe", "Katz"],
    city: "Vancouver",
    bio: "Yoga practitioner.",
    hours: 2,
    free: { days: [6, 7], from: 9, to: 17 },
  },
  // Active, but has never filled in a profile.
  "jordan.blake": { name: ["Jordan", "Blake"] },
  "owen.fraser": {
    name: ["Owen", "Fraser"],
    status: "inactive",
    city: "Victoria",
  },
  "aisha.rahman": {
    name: ["Aisha", "Rahman"],
    status: "unverified",
    city: "Vancouver",
    bio: "New to volunteering and excited to start.",
  },
  "ben.varga": {
    name: ["Ben", "Varga"],
    status: "unverified",
    city: "Burnaby",
  },
  "casey.doyle": { name: ["Casey", "Doyle"], status: "rejected" },
} as const satisfies Record<string, SeedVolunteer>;

export type InstructorKey = keyof typeof instructors;
export type VolunteerKey = keyof typeof volunteers;

type SeedSchedule = Pick<
  z.input<typeof CreateSchedule>,
  "rule" | "effectiveStart" | "effectiveEnd" | "holidays"
> & {
  time: readonly [start: string, end: string];
  needs: number;
  instructors: readonly InstructorKey[];
  volunteers: readonly VolunteerKey[];
};

export type SeedClass = {
  name: string;
  category: (typeof CLASS_CATEGORIES)[number];
  subcategory?: string;
  description?: string;
  /** File in ./images, without the extension. */
  image?: string;
  inPerson?: string;
  online?: string;
  levels?: readonly [number, number];
  draft?: true;
  schedules: readonly SeedSchedule[];
};

type SeedTerm = {
  name: string;
  startDate: string;
  endDate: string;
  published?: true;
  holidays: { startsOn: string; endsOn: string }[];
  classes: SeedClass[];
};

const KERRISDALE =
  "Kerrisdale Community Centre, 5851 West Boulevard, Vancouver, BC";
const DOUGLAS_PARK =
  "Douglas Park Community Centre, 801 West 22nd Avenue, Vancouver, BC";
const meet = (room: string) => `https://example.com/meet/${room}`;

const DAY_MINUTES = 24 * 60;

/**
 * Terms are placed around `now` so there is always a past, current, and next
 * term, and the current one always has shifts today.
 */
export function buildTerms(now: Temporal.ZonedDateTime): SeedTerm[] {
  const today = now.toPlainDate();
  const monday = today.subtract({ days: today.dayOfWeek - 1 });
  /** A date relative to this week: `day(1, 3)` is next week's Wednesday. */
  const day = (week: number, weekday: number) =>
    monday.add({ days: week * 7 + weekday - 1 }).toString();

  /** A one hour slot starting `offset` minutes from now, kept within today. */
  const slotToday = (offset: number) => {
    const minutes = now.hour * 60 + now.minute;
    const rounded = Math.floor((minutes + offset) / 5) * 5;
    const start = Temporal.PlainTime.from("00:00").add({
      minutes: Math.min(Math.max(rounded, 0), DAY_MINUTES - 65),
    });
    const format = (time: Temporal.PlainTime) =>
      time.toString({ smallestUnit: "minute" });
    return [format(start), format(start.add({ hours: 1 }))] as const;
  };
  const aroundToday = {
    type: "single",
    extraDates: [-7, 0, 7].map((days) => today.add({ days }).toString()),
  } as const;

  return [
    {
      name: "Previous term",
      startDate: day(-18, 1),
      endDate: day(-8, 5),
      published: true,
      holidays: [],
      classes: [
        {
          name: "Autumn Walks",
          category: "Other Opportunities",
          description: "A slow weekly walk among the trees, whatever the pace.",
          image: "autumn-lake",
          inPerson: DOUGLAS_PARK,
          schedules: [
            {
              rule: { type: "weekly", weekday: "WE", interval: 1 },
              time: ["10:00", "11:00"],
              needs: 2,
              instructors: ["samuel.okafor"],
              volunteers: ["owen.fraser", "volunteer"],
            },
          ],
        },
        {
          name: "Strength Basics",
          category: "Online Exercise",
          subcategory: "Strength & Balance",
          description: "Simple strength exercises using light weights at home.",
          image: "dumbbells",
          online: meet("strength-basics"),
          levels: [1, 2],
          schedules: [
            {
              rule: { type: "weekly", weekday: "FR", interval: 1 },
              time: ["09:00", "09:45"],
              needs: 1,
              instructors: ["david.kowalski"],
              volunteers: ["lucas.singh"],
            },
          ],
        },
      ],
    },
    {
      name: "Current term",
      startDate: day(-6, 1),
      endDate: day(8, 5),
      published: true,
      holidays: [
        { startsOn: day(-4, 1), endsOn: day(-4, 1) },
        { startsOn: day(3, 3), endsOn: day(3, 4) },
      ],
      classes: [
        // Placed around the current time, to exercise check-in and the dashboard.
        {
          name: "Drop-in Stretch",
          category: "In-Person Exercise",
          description: "Finished earlier today, with a check-in missing.",
          image: "meditation",
          inPerson: KERRISDALE,
          levels: [1, 4],
          schedules: [
            {
              rule: aroundToday,
              time: slotToday(-180),
              needs: 2,
              instructors: ["claire.tremblay"],
              volunteers: ["ethan.nakamura", "maya.lin"],
            },
          ],
        },
        {
          name: "Drop-in Balance",
          category: "In-Person Exercise",
          description: "In progress when seeded, with check-in open.",
          image: "plank",
          inPerson: KERRISDALE,
          levels: [2, 3],
          schedules: [
            {
              rule: aroundToday,
              time: slotToday(-10),
              needs: 3,
              instructors: ["instructor"],
              volunteers: ["volunteer", "lucas.singh"],
            },
          ],
        },
        {
          name: "Drop-in Social",
          category: "Other Opportunities",
          description: "Starts later today.",
          image: "soup",
          inPerson: DOUGLAS_PARK,
          schedules: [
            {
              rule: aroundToday,
              time: slotToday(180),
              needs: 2,
              instructors: ["samuel.okafor"],
              volunteers: ["noah.bergman", "sofia.moreno"],
            },
          ],
        },
        {
          name: "Strength & Balance",
          category: "Online Exercise",
          subcategory: "Strength & Balance",
          description:
            "A full-body class that builds strength and steadiness. Work standing, or hold a chair for support.",
          image: "dumbbells",
          online: meet("strength-balance"),
          levels: [2, 3],
          schedules: [
            {
              // Early, so `volunteer` is rarely double-booked with the drop-ins.
              rule: { type: "weekly", weekday: "MO", interval: 1 },
              time: ["08:00", "09:00"],
              needs: 3,
              instructors: ["david.kowalski"],
              volunteers: ["volunteer", "amara.mensah", "ethan.nakamura"],
            },
            {
              rule: { type: "weekly", weekday: "TH", interval: 1 },
              time: ["10:00", "11:00"],
              needs: 3,
              instructors: ["david.kowalski", "claire.tremblay"],
              volunteers: ["maya.lin"],
            },
          ],
        },
        {
          name: "Chair Yoga",
          category: "Online Exercise",
          subcategory: "Yoga",
          description:
            "Gentle yoga from a chair, with a focus on breathing and posture.",
          image: "ocean",
          online: meet("chair-yoga"),
          levels: [1, 2],
          schedules: [
            {
              rule: { type: "weekly", weekday: "TU", interval: 1 },
              time: ["09:00", "09:45"],
              needs: 2,
              instructors: ["priya.patel"],
              volunteers: ["ethan.nakamura", "lucas.singh"],
              holidays: [{ from: day(2, 2), to: day(2, 2) }],
            },
            {
              rule: { type: "weekly", weekday: "FR", interval: 1 },
              time: ["11:00", "11:45"],
              needs: 2,
              instructors: ["priya.patel"],
              volunteers: ["maya.lin", "noah.bergman"],
            },
          ],
        },
        {
          name: "Rhythm Circle",
          category: "Creative & Expressive",
          description:
            "Make music together with hand drums. No experience needed.",
          image: "drums",
          inPerson: DOUGLAS_PARK,
          schedules: [
            {
              rule: { type: "weekly", weekday: "TU", interval: 1 },
              time: ["13:00", "14:30"],
              needs: 2,
              instructors: ["marcus.chen"],
              volunteers: ["liam.oconnor", "chloe.bouchard"],
            },
          ],
        },
        {
          name: "Open Paint Studio",
          category: "Creative & Expressive",
          description: "Bring an idea or find one here. Materials provided.",
          image: "paint",
          inPerson: KERRISDALE,
          schedules: [
            {
              rule: { type: "weekly", weekday: "WE", interval: 2 },
              time: ["13:00", "15:00"],
              needs: 2,
              instructors: ["marcus.chen", "instructor"],
              volunteers: ["amara.mensah", "sofia.moreno"],
            },
          ],
        },
        {
          name: "Drawing Patterns",
          category: "Creative & Expressive",
          description:
            "Relaxing, repetitive drawing, one small tile at a time.",
          image: "patterns",
          online: meet("drawing-patterns"),
          schedules: [
            {
              rule: { type: "weekly", weekday: "MO", interval: 1 },
              time: ["13:30", "14:30"],
              needs: 1,
              instructors: ["marcus.chen"],
              volunteers: ["sofia.moreno"],
              effectiveStart: day(-2, 1),
              effectiveEnd: day(4, 1),
            },
          ],
        },
        {
          name: "Seasonal Kitchen",
          category: "Food & Nutrition",
          description:
            "Cook along with simple recipes based on what's in season.",
          image: "produce",
          online: meet("seasonal-kitchen"),
          schedules: [
            {
              rule: { type: "weekly", weekday: "TH", interval: 1 },
              time: ["15:00", "16:30"],
              needs: 2,
              instructors: ["samuel.okafor"],
              volunteers: ["maya.lin", "chloe.bouchard"],
            },
          ],
        },
        {
          name: "Community Garden",
          category: "Other Opportunities",
          subcategory: "Intergenerational Projects",
          description: "Planting, weeding, and good company.",
          image: "garden",
          inPerson: DOUGLAS_PARK,
          schedules: [
            {
              rule: { type: "weekly", weekday: "SA", interval: 1 },
              time: ["10:00", "12:00"],
              needs: 4,
              instructors: ["samuel.okafor"],
              volunteers: ["zoe.katz"],
            },
          ],
        },
        {
          name: "Book Club",
          category: "Creative & Expressive",
          description: "One book a month, chosen by the group.",
          image: "books",
          online: meet("book-club"),
          schedules: [
            {
              rule: { type: "monthly", weekday: "FR", nth: 2 },
              time: ["14:00", "15:00"],
              needs: 1,
              instructors: ["claire.tremblay"],
              volunteers: ["noah.bergman"],
            },
          ],
        },
        {
          name: "Care Partner Circle",
          category: "Care Partner Workshops",
          description:
            "A place for care partners to share experiences and ideas.",
          image: "holding-hands",
          online: meet("care-partners"),
          schedules: [
            {
              rule: {
                type: "single",
                extraDates: [day(-3, 3), day(1, 3), day(5, 3)],
              },
              time: ["17:30", "19:00"],
              needs: 1,
              instructors: ["claire.tremblay"],
              volunteers: ["amara.mensah"],
            },
          ],
        },
        {
          name: "Stories at Work",
          category: "IMPACT 360",
          description: "Write and share short stories from your working life.",
          image: "writing",
          inPerson: KERRISDALE,
          schedules: [
            {
              // Nobody is assigned yet.
              rule: { type: "weekly", weekday: "FR", interval: 1 },
              time: ["15:00", "16:00"],
              needs: 2,
              instructors: ["instructor"],
              volunteers: [],
            },
          ],
        },
        {
          name: "Improv for Beginners",
          category: "Creative & Expressive",
          description: "A draft class, ready to publish.",
          image: "stage",
          inPerson: DOUGLAS_PARK,
          draft: true,
          schedules: [
            {
              rule: { type: "weekly", weekday: "TH", interval: 1 },
              time: ["17:00", "18:00"],
              needs: 2,
              instructors: ["marcus.chen"],
              volunteers: ["chloe.bouchard"],
              effectiveStart: day(2, 1),
            },
          ],
        },
      ],
    },
    {
      name: "Next term",
      startDate: day(10, 1),
      endDate: day(22, 5),
      holidays: [{ startsOn: day(14, 1), endsOn: day(14, 1) }],
      classes: [
        {
          name: "Knitting Together",
          category: "Other Opportunities",
          description: "Knit, crochet, or just enjoy the conversation.",
          image: "yarn",
          inPerson: KERRISDALE,
          draft: true,
          schedules: [
            {
              rule: { type: "weekly", weekday: "MO", interval: 1 },
              time: ["10:00", "11:30"],
              needs: 2,
              instructors: ["claire.tremblay"],
              volunteers: ["amara.mensah", "volunteer"],
            },
          ],
        },
        {
          name: "Healthy Bowls",
          category: "Food & Nutrition",
          description: "Balanced meals that come together in one bowl.",
          image: "grain-bowl",
          online: meet("healthy-bowls"),
          draft: true,
          schedules: [
            {
              rule: { type: "weekly", weekday: "TH", interval: 1 },
              time: ["12:00", "13:00"],
              needs: 1,
              instructors: ["samuel.okafor"],
              volunteers: [],
            },
          ],
        },
        // Incomplete drafts: no schedule, then no image or details either.
        {
          name: "Journalling",
          category: "Creative & Expressive",
          description: "Short prompts and quiet time to write.",
          image: "journal",
          draft: true,
          schedules: [],
        },
        {
          name: "Gallery Visit",
          category: "Other Opportunities",
          draft: true,
          schedules: [],
        },
      ],
    },
  ];
}

export type SeedCoverage = {
  requester: VolunteerKey;
  className: string;
  /** Count matching shifts (cancelled for cancelled requests, otherwise active). */
  occurrence: number;
  status: CoverageStatus;
  category: CoverageRequestCategory;
  details: string;
  comments?: string;
  coveredBy?: VolunteerKey;
};

/** `volunteer` has a request in every state, and can pick up others' shifts. */
export const coverage: SeedCoverage[] = [
  {
    requester: "volunteer",
    className: "Strength & Balance",
    occurrence: 1,
    status: "open",
    category: "conflict",
    details: "I have an exam at the same time.",
    comments: "The class runs itself, but someone should watch the chat.",
  },
  {
    requester: "volunteer",
    className: "Strength & Balance",
    occurrence: 2,
    status: "resolved",
    category: "health",
    details: "Dental appointment that morning.",
    coveredBy: "maya.lin",
  },
  {
    requester: "volunteer",
    className: "Strength & Balance",
    occurrence: 3,
    status: "withdrawn",
    category: "other",
    details: "I thought I would be away, but my plans changed.",
  },
  {
    requester: "volunteer",
    className: "Strength & Balance",
    occurrence: -1,
    status: "resolved",
    category: "transportation",
    details: "My train was cancelled.",
    coveredBy: "jordan.blake",
  },
  {
    requester: "volunteer",
    className: "Autumn Walks",
    occurrence: -1,
    status: "cancelled",
    category: "conflict",
    details: "I have a morning appointment.",
  },
  {
    requester: "ethan.nakamura",
    className: "Chair Yoga",
    occurrence: 0,
    status: "open",
    category: "health",
    details: "Recovering from a cold.",
  },
  {
    requester: "noah.bergman",
    className: "Chair Yoga",
    occurrence: 0,
    status: "open",
    category: "emergency",
    details: "Family emergency, sorry for the short notice.",
  },
  {
    requester: "maya.lin",
    className: "Seasonal Kitchen",
    occurrence: 1,
    status: "open",
    category: "conflict",
    details: "Placement interview.",
    comments: "Recipe cards are in the shared folder.",
  },
  {
    requester: "liam.oconnor",
    className: "Rhythm Circle",
    occurrence: 1,
    status: "open",
    category: "transportation",
    details: "No car that day.",
  },
  {
    requester: "zoe.katz",
    className: "Community Garden",
    // Two weeks out, clear of the drop-in classes placed around today.
    occurrence: 2,
    status: "resolved",
    category: "other",
    details: "Away for the weekend.",
    coveredBy: "volunteer",
  },
  {
    requester: "sofia.moreno",
    className: "Drop-in Social",
    occurrence: 0,
    status: "open",
    category: "health",
    details: "Not feeling well.",
  },
  {
    // Nobody picked this one up.
    requester: "chloe.bouchard",
    className: "Rhythm Circle",
    occurrence: -1,
    status: "open",
    category: "conflict",
    details: "Double-booked.",
  },
];

/** Cancelled occurrences, counted across the class like coverage above. */
export const cancellations = [
  {
    className: "Autumn Walks",
    occurrence: -1,
    reason: "The trail was closed due to flooding.",
  },
  {
    className: "Rhythm Circle",
    occurrence: 2,
    reason: "The room is being used for a community event.",
  },
  {
    className: "Seasonal Kitchen",
    occurrence: -2,
    reason: "The instructor was unwell.",
  },
];

export const preferences: { volunteer: VolunteerKey; className: string }[] = [
  { volunteer: "volunteer", className: "Chair Yoga" },
  { volunteer: "volunteer", className: "Rhythm Circle" },
  { volunteer: "maya.lin", className: "Seasonal Kitchen" },
  { volunteer: "zoe.katz", className: "Chair Yoga" },
];
