// Emit counts only. Raw reports from deployed journeys may contain sessions.
module.exports = class BrowserResults {
  onBegin(_config, suite) {
    this.tests = suite.allTests();
  }

  async onEnd(result) {
    const passed = this.tests.filter(test =>
      test.expectedStatus === 'passed' && test.results.length === 1 &&
      test.results[0].status === 'passed' && test.results[0].retry === 0);
    if (!passed.length || passed.length !== this.tests.length || result.status !== 'passed') {
      console.error(`Only ${passed.length} of ${this.tests.length} browser checks passed on first attempt`);
      return { status: 'failed' };
    }
    console.log(`Verified browser checks: ${passed.length}`);
  }
};
