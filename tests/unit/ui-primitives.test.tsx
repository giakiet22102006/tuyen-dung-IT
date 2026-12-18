import * as React from "react";
import { describe, expect, it, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

afterEach(() => {
  cleanup();
  document.body.style.overflow = "";
  delete document.body.dataset.vnScrollLockCount;
  delete document.body.dataset.vnScrollLockPrevOverflow;
});

describe("Dialog accessibility & scroll lock", () => {
  it("locks body scroll, traps Tab focus, applies max-h overflow classes, and restores focus on close", () => {
    document.body.style.overflow = "auto";

    render(
      <Dialog>
        <DialogTrigger>Mở hộp thoại</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Xác nhận</DialogTitle>
          </DialogHeader>
          <button type="button">Nút đầu tiên</button>
          <button type="button">Nút thứ hai</button>
        </DialogContent>
      </Dialog>,
    );

    const trigger = screen.getByRole("button", { name: "Mở hộp thoại" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Xác nhận" });
    expect(dialog.className).toContain("max-h-[calc(100dvh-2rem)]");
    expect(dialog.className).toContain("overflow-y-auto");
    expect(document.body.style.overflow).toBe("hidden");

    const firstBtn = screen.getByRole("button", { name: "Nút đầu tiên" });
    const closeBtn = screen.getByRole("button", { name: "Đóng" });
    expect(document.activeElement).toBe(firstBtn);

    // Shift+Tab from first focusable wraps to last (close button)
    fireEvent.keyDown(window, { key: "Shift" });
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(closeBtn);

    // Tab from last wraps back to first
    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement).toBe(firstBtn);

    // Escape closes dialog, restores overflow and trigger focus
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("auto");
    expect(document.activeElement).toBe(trigger);
  });
});

describe("Sheet accessibility & reference-counted scroll lock", () => {
  it("traps focus, restores focus on close, and reference-counts scroll lock with nested Dialog", () => {
    function NestedOverlays() {
      const [sheetOpen, setSheetOpen] = React.useState(false);
      const [dialogOpen, setDialogOpen] = React.useState(false);

      return (
        <div>
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
            <SheetTrigger>Mở ngăn kéo</SheetTrigger>
            <SheetContent>
              <SheetHeader>
                <SheetTitle>Ngăn kéo bộ lọc</SheetTitle>
              </SheetHeader>
              <button type="button" onClick={() => setDialogOpen(true)}>
                Mở xác nhận
              </button>
            </SheetContent>
          </Sheet>

          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Xác nhận lồng nhau</DialogTitle>
              </DialogHeader>
              <button type="button" onClick={() => setDialogOpen(false)}>
                Xong
              </button>
            </DialogContent>
          </Dialog>
        </div>
      );
    }

    render(<NestedOverlays />);

    const sheetTrigger = screen.getByRole("button", { name: "Mở ngăn kéo" });
    sheetTrigger.focus();
    fireEvent.click(sheetTrigger);

    const sheetDialog = screen.getByRole("dialog", { name: "Ngăn kéo bộ lọc" });
    expect(sheetDialog.className).toContain("overflow-y-auto");
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.body.dataset.vnScrollLockCount).toBe("1");

    // Open nested dialog -> lock count becomes 2
    fireEvent.click(screen.getByRole("button", { name: "Mở xác nhận" }));
    expect(document.body.dataset.vnScrollLockCount).toBe("2");

    // Close nested dialog -> lock count drops to 1, body remains locked
    fireEvent.click(screen.getByRole("button", { name: "Xong" }));
    expect(document.body.dataset.vnScrollLockCount).toBe("1");
    expect(document.body.style.overflow).toBe("hidden");

    // Close sheet -> lock count clears, body overflow unlocked, focus restored
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(document.body.dataset.vnScrollLockCount).toBeUndefined();
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(sheetTrigger);
  });
});

describe("DropdownMenu mobile safety & WAI-ARIA keyboard navigation", () => {
  it("applies min-w-0 max-w-full wrapper and supports ArrowDown/ArrowUp/Home/End/Escape", () => {
    const { container } = render(
      <DropdownMenu>
        <DropdownMenuTrigger>Tùy chọn</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Hồ sơ</DropdownMenuItem>
          <DropdownMenuItem disabled>Bị khóa</DropdownMenuItem>
          <DropdownMenuItem>Cài đặt</DropdownMenuItem>
          <DropdownMenuItem>Đăng xuất</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain("min-w-0");
    expect(wrapper.className).toContain("max-w-full");

    const trigger = screen.getByRole("button", { name: "Tùy chọn" });
    trigger.focus();

    // ArrowDown opens menu and focuses first enabled item
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const menu = screen.getByRole("menu");
    const item1 = screen.getByRole("menuitem", { name: "Hồ sơ" });
    const item3 = screen.getByRole("menuitem", { name: "Cài đặt" });
    const item4 = screen.getByRole("menuitem", { name: "Đăng xuất" });
    expect(document.activeElement).toBe(item1);

    // ArrowDown skips disabled item and moves to Cài đặt
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(item3);

    // End moves to last item
    fireEvent.keyDown(menu, { key: "End" });
    expect(document.activeElement).toBe(item4);

    // ArrowDown wraps to first item
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(item1);

    // ArrowUp wraps to last item
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(document.activeElement).toBe(item4);

    // Home moves to first item
    fireEvent.keyDown(menu, { key: "Home" });
    expect(document.activeElement).toBe(item1);

    // Escape closes menu and returns focus to trigger
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });
});

describe("Tabs WAI-ARIA keyboard navigation", () => {
  it("supports ArrowRight, ArrowLeft, Home, and End with roving tabIndex", () => {
    render(
      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Tổng quan</TabsTrigger>
          <TabsTrigger value="salary">Lương thưởng</TabsTrigger>
          <TabsTrigger value="reviews">Đánh giá</TabsTrigger>
        </TabsList>
        <TabsContent value="overview">Nội dung tổng quan</TabsContent>
        <TabsContent value="salary">Nội dung lương thưởng</TabsContent>
        <TabsContent value="reviews">Nội dung đánh giá</TabsContent>
      </Tabs>,
    );

    const tablist = screen.getByRole("tablist");
    const tab1 = screen.getByRole("tab", { name: "Tổng quan" });
    const tab2 = screen.getByRole("tab", { name: "Lương thưởng" });
    const tab3 = screen.getByRole("tab", { name: "Đánh giá" });

    expect(tab1).toHaveAttribute("aria-selected", "true");
    expect(tab1).toHaveAttribute("tabindex", "0");
    expect(tab2).toHaveAttribute("tabindex", "-1");

    tab1.focus();
    fireEvent.keyDown(tablist, { key: "ArrowRight" });
    expect(document.activeElement).toBe(tab2);
    expect(tab2).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Nội dung lương thưởng")).toBeInTheDocument();

    fireEvent.keyDown(tablist, { key: "End" });
    expect(document.activeElement).toBe(tab3);
    expect(tab3).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(tablist, { key: "ArrowRight" });
    expect(document.activeElement).toBe(tab1);
    expect(tab1).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(tablist, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(tab3);
    expect(tab3).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(tablist, { key: "Home" });
    expect(document.activeElement).toBe(tab1);
    expect(tab1).toHaveAttribute("aria-selected", "true");
  });
});
