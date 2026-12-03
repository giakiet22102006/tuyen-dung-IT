const mockNotification = {
  create: jest.fn(),
  find: jest.fn(),
  countDocuments: jest.fn(),
  findOneAndUpdate: jest.fn(),
  updateMany: jest.fn(),
};

jest.mock("../src/models", () => ({
  Notification: mockNotification,
}));

const notificationService = require("../src/services/notification.service");

describe("notification.service unit tests", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("createNotification", () => {
    test("returns null when required fields are missing", async () => {
      expect(await notificationService.createNotification({ recipientId: "1" })).toBeNull();
      expect(
        await notificationService.createNotification({
          recipientId: "1",
          recipientType: "candidate",
          title: "Hi",
        })
      ).toBeNull();
      expect(mockNotification.create).not.toHaveBeenCalled();
    });

    test("creates notification with defaults and returns created document", async () => {
      const created = { _id: "n1", title: "Hello" };
      mockNotification.create.mockResolvedValue(created);

      const res = await notificationService.createNotification({
        recipientId: "c1",
        recipientType: "candidate",
        title: "Hello",
        message: "World",
      });

      expect(mockNotification.create).toHaveBeenCalledWith({
        recipientId: "c1",
        recipientType: "candidate",
        title: "Hello",
        message: "World",
        link: "#",
        type: "system",
        isRead: false,
      });
      expect(res).toBe(created);
    });

    test("returns null when Notification.create throws", async () => {
      const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      mockNotification.create.mockRejectedValue(new Error("DB error"));

      const res = await notificationService.createNotification({
        recipientId: "c1",
        recipientType: "candidate",
        title: "Hello",
        message: "World",
        link: "/jobs",
        type: "application",
      });

      expect(res).toBeNull();
      errSpy.mockRestore();
    });
  });

  describe("getNotifications", () => {
    test("returns sorted and limited lean notifications", async () => {
      const list = [{ _id: "n1" }, { _id: "n2" }];
      const lean = jest.fn().mockResolvedValue(list);
      const limit = jest.fn().mockReturnValue({ lean });
      const sort = jest.fn().mockReturnValue({ limit });
      mockNotification.find.mockReturnValue({ sort });

      const res = await notificationService.getNotifications("c1", "candidate", 10);

      expect(mockNotification.find).toHaveBeenCalledWith({
        recipientId: "c1",
        recipientType: "candidate",
      });
      expect(sort).toHaveBeenCalledWith({ createdAt: -1 });
      expect(limit).toHaveBeenCalledWith(10);
      expect(res).toEqual(list);
    });

    test("returns empty array on query failure", async () => {
      const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      mockNotification.find.mockImplementation(() => {
        throw new Error("Find error");
      });

      const res = await notificationService.getNotifications("c1", "candidate");
      expect(res).toEqual([]);
      errSpy.mockRestore();
    });
  });

  describe("getUnreadCount", () => {
    test("returns unread count and 0 on error", async () => {
      mockNotification.countDocuments.mockResolvedValue(4);
      expect(await notificationService.getUnreadCount("c1", "candidate")).toBe(4);

      mockNotification.countDocuments.mockRejectedValue(new Error("Count error"));
      expect(await notificationService.getUnreadCount("c1", "candidate")).toBe(0);
    });
  });

  describe("markAsRead", () => {
    test("updates notification and returns updated doc, or null on error", async () => {
      const updated = { _id: "n1", isRead: true };
      mockNotification.findOneAndUpdate.mockResolvedValue(updated);

      const res = await notificationService.markAsRead("n1", "c1");
      expect(mockNotification.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: "n1", recipientId: "c1" },
        { isRead: true },
        { new: true }
      );
      expect(res).toBe(updated);

      mockNotification.findOneAndUpdate.mockRejectedValue(new Error("Update error"));
      expect(await notificationService.markAsRead("n1", "c1")).toBeNull();
    });
  });

  describe("markAllAsRead", () => {
    test("returns true on success and false on error", async () => {
      mockNotification.updateMany.mockResolvedValue({ modifiedCount: 3 });
      expect(await notificationService.markAllAsRead("c1", "employer")).toBe(true);
      expect(mockNotification.updateMany).toHaveBeenCalledWith(
        { recipientId: "c1", recipientType: "employer", isRead: false },
        { isRead: true }
      );

      mockNotification.updateMany.mockRejectedValue(new Error("Bulk error"));
      expect(await notificationService.markAllAsRead("c1", "employer")).toBe(false);
    });
  });
});
