// tests/job.service.unit.test.js
jest.mock("../src/models", () => ({
  Job: {
    countDocuments: jest.fn(),
    find: jest.fn(),
    aggregate: jest.fn(),
  },
  Employer: {
    findOne: jest.fn(),
    find: jest.fn(),
  },
}));

jest.mock("../src/services/fuzzySearch.service", () => ({
  findDidYouMean: jest.fn().mockResolvedValue(null),
  clearVocabCache: jest.fn(),
}));

const { Job } = require("../src/models");
const { searchJobs, clearStatsCache } = require("../src/services/job.service");

describe("job.service searchJobs short-TTL cache", () => {
  const originalFlag = process.env.ENABLE_SEARCH_CACHE_IN_TEST;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.ENABLE_SEARCH_CACHE_IN_TEST = "1";
    clearStatsCache();

    const chain = {
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      populate: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([
        { _id: "job1", title: "Senior Node.js Engineer", slug: "senior-nodejs" },
      ]),
    };
    Job.countDocuments.mockResolvedValue(1);
    Job.find.mockReturnValue(chain);
  });

  afterAll(() => {
    if (originalFlag === undefined) {
      delete process.env.ENABLE_SEARCH_CACHE_IN_TEST;
    } else {
      process.env.ENABLE_SEARCH_CACHE_IN_TEST = originalFlag;
    }
    clearStatsCache();
  });

  test("serves repeated and reordered filter queries from cache without extra DB hits", async () => {
    const first = await searchJobs({ city: "ha-noi", skill: ["nodejs", "reactjs"], page: "1" });
    const second = await searchJobs({ skill: ["reactjs", "nodejs"], city: "ha-noi", page: "1" });

    expect(first.jobs).toHaveLength(1);
    expect(second.jobs).toHaveLength(1);
    expect(Job.countDocuments).toHaveBeenCalledTimes(1);
    expect(Job.find).toHaveBeenCalledTimes(1);
  });

  test("clearStatsCache() invalidates cached search results", async () => {
    await searchJobs({ city: "ha-noi" });
    expect(Job.countDocuments).toHaveBeenCalledTimes(1);

    clearStatsCache();

    await searchJobs({ city: "ha-noi" });
    expect(Job.countDocuments).toHaveBeenCalledTimes(2);
    expect(Job.find).toHaveBeenCalledTimes(2);
  });
});
