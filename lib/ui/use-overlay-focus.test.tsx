import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { expect, it } from "vitest";
import { DialogSurface } from "./dialog-surface";

function Example({ mountOnOpen }: Readonly<{ mountOnOpen: boolean }>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open details
      </button>
      {open || !mountOnOpen ? (
        <DialogSurface open={open} onClose={() => setOpen(false)}>
          {/* biome-ignore lint/a11y/noAutofocus: The case under test is a control that takes focus on mount. */}
          <button type="button" autoFocus>
            Close
          </button>
        </DialogSurface>
      ) : null}
    </>
  );
}

it.each([false, true])(
  "returns focus to the opener when a control inside takes focus on mount (mounted on open: %s)",
  async (mountOnOpen) => {
    render(<Example mountOnOpen={mountOnOpen} />);
    const opener = screen.getByRole("button", { name: "Open details" });
    opener.focus();
    fireEvent.click(opener);
    const close = screen.getByRole("button", { name: "Close" });
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
  },
);
