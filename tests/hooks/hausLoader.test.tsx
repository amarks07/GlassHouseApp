/// <reference types="jest" />
import { render, screen } from "@testing-library/react-native";

import { HausLoader } from "../../src/components/HausLoader";

test("the loader is announced as a progress bar, labelled Loading by default", async () => {
  await render(<HausLoader />);
  const el = screen.getByRole("progressbar");
  expect(el.props.accessibilityLabel).toBe("Loading");
});

test("a custom label is spoken instead", async () => {
  await render(<HausLoader label="Connecting to Home Assistant" />);
  expect(screen.getByLabelText("Connecting to Home Assistant")).toBeTruthy();
});

test("label null hides it from screen readers when its parent already says it is busy", async () => {
  await render(<HausLoader label={null} />);
  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(
    screen.getByTestId("haus-loader", { includeHiddenElements: true }).props
      .importantForAccessibility,
  ).toBe("no-hide-descendants");
});
