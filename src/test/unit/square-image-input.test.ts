import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { ClassFormProvider } from "@/components/classes/edit/class-form-provider";
import { ClassImageInput } from "@/components/classes/edit/content/class-image-input";
import { GeneralProfileFormProvider } from "@/components/settings/pages/profile/general/general-form-provider";
import { ProfileImageInput } from "@/components/settings/pages/profile/general/profile-image-input";
import type { Button } from "@/components/ui/button";
import type * as ButtonModule from "@/components/ui/button";
import type * as JsxRuntime from "react/jsx-dev-runtime";

type ButtonProps = ComponentProps<typeof Button>;

const mocks = vi.hoisted(() => ({
  buttons: [] as unknown[],
  openFileDialog: vi.fn(),
}));

// Static rendering has no DOM, so keep each button's props to press it.
vi.mock("@/components/ui/button", async (importOriginal) => {
  const original = await importOriginal<typeof ButtonModule>();
  return {
    ...original,
    Button: (props: ButtonProps) => {
      mocks.buttons.push(props);
      return createElement(original.Button, props);
    },
  };
});
// Refs stay empty too, so attach a stand-in to the file input itself.
vi.mock("react/jsx-dev-runtime", async (importOriginal) => {
  const original = await importOriginal<typeof JsxRuntime>();
  return {
    ...original,
    jsxDEV: (...args: Parameters<typeof original.jsxDEV>) => {
      const props = args[1] as ComponentProps<"input">;
      if (args[0] === "input" && props.type === "file" && props.ref)
        Object.assign(props.ref, { current: { click: mocks.openFileDialog } });
      return original.jsxDEV(...args);
    },
  };
});

const surfaces = [
  {
    surface: "class editor",
    name: "Click to upload cover image",
    render: () =>
      renderToStaticMarkup(
        createElement(
          ClassFormProvider,
          {
            initial: {
              name: "",
              description: null,
              location: null,
              category: "",
              subcategory: null,
              schedules: [],
              endedSchedules: [],
              image: null,
            },
            onSubmit: vi.fn(),
          },
          createElement(ClassImageInput),
        ),
      ),
  },
  {
    surface: "profile settings",
    name: "Click to upload profile picture",
    render: () =>
      renderToStaticMarkup(
        // eslint-disable-next-line react/no-children-prop -- the provider's type requires children in its props
        createElement(GeneralProfileFormProvider, {
          initial: { firstName: "", lastName: "", email: "", image: null },
          onSubmit: vi.fn(),
          children: createElement(ProfileImageInput),
        }),
      ),
  },
];

beforeEach(() => {
  mocks.buttons.length = 0;
  mocks.openFileDialog.mockReset();
});

it.each(surfaces)(
  "gives the $surface a focusable upload button that names the image",
  ({ name, render }) => {
    const button = render()
      .match(/<button[^>]*>[^<]*/g)
      ?.find((tag) => tag.includes(`aria-label="${name}"`));

    expect(button).toContain('type="button"');
    expect(button).toMatch(/>click to upload$/);
    expect(button).not.toContain('tabindex="-1"');
    expect(button).not.toContain('disabled=""');
  },
);

it.each(surfaces)(
  "opens the file picker once from the $surface",
  ({ name, render }) => {
    // With an id, a label could target the input and open the picker again.
    const input = /<input[^>]*type="file"[^>]*>/.exec(render())?.[0];
    expect(input).toBeDefined();
    expect(input).not.toContain(" id=");

    const button = (mocks.buttons as ButtonProps[]).find(
      (props) => props["aria-label"] === name,
    );
    const event = { stopPropagation: vi.fn(), defaultPrevented: false };
    button?.onClick?.(
      event as unknown as Parameters<NonNullable<ButtonProps["onClick"]>>[0],
    );

    expect(mocks.openFileDialog).toHaveBeenCalledOnce();
    // The surrounding drop area opens the picker for clicks that reach it.
    expect(event.stopPropagation).toHaveBeenCalledOnce();
  },
);
