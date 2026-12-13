import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HashScrollAnchor } from "./HashScrollAnchor";

describe("HashScrollAnchor", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("scrolls instantly to the matching hash target on mount, timed layout settle, and hashchange", () => {
    vi.useFakeTimers();
    const scrollIntoView = vi.fn();
    const target = document.createElement("div");
    target.id = "domain-rating";
    target.scrollIntoView = scrollIntoView;
    document.body.appendChild(target);

    const raf = vi
      .spyOn(window, "requestAnimationFrame")
      .mockImplementation((cb: FrameRequestCallback) => {
        cb(0);
        return 1;
      });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    window.history.replaceState(null, "", "/dashboard#domain-rating");
    render(<HashScrollAnchor targetId="domain-rating" />);

    expect(raf).toHaveBeenCalledOnce();
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "auto", block: "start" });

    scrollIntoView.mockClear();
    vi.advanceTimersByTime(700);
    expect(scrollIntoView).toHaveBeenCalledTimes(3);
    expect(scrollIntoView).toHaveBeenLastCalledWith({ behavior: "auto", block: "start" });

    scrollIntoView.mockClear();
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "auto", block: "start" });

    target.remove();
  });

  it("stops settling after user interaction", () => {
    vi.useFakeTimers();
    const scrollIntoView = vi.fn();
    const target = document.createElement("div");
    target.id = "domain-rating";
    target.scrollIntoView = scrollIntoView;
    document.body.appendChild(target);

    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    window.history.replaceState(null, "", "/dashboard#domain-rating");
    render(<HashScrollAnchor targetId="domain-rating" />);

    scrollIntoView.mockClear();
    window.dispatchEvent(new Event("wheel"));
    vi.advanceTimersByTime(700);
    expect(scrollIntoView).not.toHaveBeenCalled();

    target.remove();
  });

  it("scrolls when URL hash updates after initial mount", () => {
    vi.useFakeTimers();
    const scrollIntoView = vi.fn();
    const target = document.createElement("div");
    target.id = "domain-rating";
    target.scrollIntoView = scrollIntoView;
    document.body.appendChild(target);

    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    window.history.replaceState(null, "", "/dashboard");
    render(<HashScrollAnchor targetId="domain-rating" />);
    expect(scrollIntoView).not.toHaveBeenCalled();

    window.history.replaceState(null, "", "/dashboard#domain-rating");
    vi.advanceTimersByTime(120);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "auto", block: "start" });

    target.remove();
  });
});
