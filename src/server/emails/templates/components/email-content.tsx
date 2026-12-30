import { Button, Section, Text } from "@react-email/components";
import type { ComponentProps, ReactNode } from "react";
import { baseUrl } from "./email-layout";

/** Opening text sits right under the title. */
export function EmailText({
  opening = false,
  children,
}: {
  opening?: boolean;
  children: ReactNode;
}) {
  return (
    <Text
      className={`${opening ? "mt-0 " : ""}text-base leading-relaxed text-muted-foreground`}
    >
      {children}
    </Text>
  );
}

export function Strong(props: ComponentProps<"strong">) {
  return <strong className="text-foreground" {...props} />;
}

/** A titled box of details, one per line. */
export function EmailPanel({
  title,
  lines,
}: {
  title: ReactNode;
  lines: string[];
}) {
  return (
    <Section className="my-4 rounded-lg bg-muted p-4">
      <Text className="m-0 text-sm font-medium text-foreground">{title}</Text>
      {lines.map((line) => (
        <Text key={line} className="m-0 mt-1 text-sm text-muted-foreground">
          {line}
        </Text>
      ))}
    </Section>
  );
}

/** Opens a page of the app. `href` can be a path. */
export function EmailButton({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Section className="my-4 text-center">
      <Button
        href={new URL(href, baseUrl).toString()}
        className="rounded-md bg-primary px-6 py-3 text-sm font-medium text-white"
      >
        {children}
      </Button>
    </Section>
  );
}

/** A one-time link, repeated as text in case the button doesn't work. */
export function EmailActionLink({
  url,
  children,
}: {
  url: string;
  children: ReactNode;
}) {
  return (
    <>
      <Section className="my-6 text-center">
        <Button
          href={url}
          className="rounded-lg bg-primary px-8 py-3 text-center text-base font-normal text-primary-foreground no-underline"
        >
          {children}
        </Button>
      </Section>
      <Text className="break-all text-sm leading-relaxed text-muted-foreground">
        Or copy and paste this link: {url}
      </Text>
    </>
  );
}

export function EmailGreeting({ name }: { name?: string }) {
  return <EmailText opening>Hi{name ? ` ${name}` : ""},</EmailText>;
}

/** What to do about a message you didn't ask for. */
export function EmailFootnote({ children }: { children: ReactNode }) {
  return (
    <Text className="text-sm leading-relaxed text-muted-foreground">
      {children}
    </Text>
  );
}
