module.exports = {
  testEnvironment: "node",
  setupFiles: ["<rootDir>/tests/setupEnv.js"],
  testPathIgnorePatterns: ["/node_modules/", "/e2e/"],
  collectCoverageFrom: ["src/**/*.js", "!src/scripts/**"],
  coverageThreshold: {
    global: {
      statements: 75,
      lines: 75,
      functions: 76,
      branches: 65,
    },
  },
};
