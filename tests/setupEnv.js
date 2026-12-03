// Ensure required environment variables exist when running Jest in CI or fresh worktrees without .env
if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = "test";
}
if (!process.env.MONGODB_URI) {
  process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/vn_itjobs_test";
}
if (!process.env.COOKIE_SECRET) {
  process.env.COOKIE_SECRET = "test-cookie-secret-at-least-32-chars-long";
}
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = "test-jwt-secret-at-least-32-chars-long-123";
}
if (!process.env.ADMIN_JWT_SECRET) {
  process.env.ADMIN_JWT_SECRET = "test-admin-jwt-secret-at-least-32-chars-123";
}
